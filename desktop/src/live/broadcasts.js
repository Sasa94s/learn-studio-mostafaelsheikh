"use strict";

const { call, form, idFrom } = require("../social/http");
const { GRAPH } = require("../social/meta");

/**
 * Live videos made through a connected account: YouTube (Live Streaming API) and Facebook Pages
 * (Live Video API). Each returns where to send the stream and how to end it. Instagram and X have
 * no public API for this, so those two always use a pasted address and key.
 */

const YT = "https://www.googleapis.com/youtube/v3";

function youtubeHelp(err) {
  if (/live streaming|liveStreamingNotEnabled/i.test(err.message)) {
    err.message = "YouTube: live streaming is not on for this channel yet. Turn it on at youtube.com/features; the first time can take 24 hours.";
  } else if (/insufficient|scope/i.test(err.message)) {
    err.message = "YouTube: this account was connected without live streaming. Connect it again in Publish > Accounts.";
  }
  return err;
}

async function createYouTube({ fetch, accessToken, now = Date.now }, { title, description, privacy, madeForKids }) {
  const post = async (path, body, options) =>
    (
      await call(
        fetch,
        "YouTube live",
        `${YT}/${path}`,
        { method: "POST", headers: { authorization: `Bearer ${await accessToken()}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) },
        options
      )
    ).json || {};
  let id = null;
  const end = async () => {
    try {
      await post(`liveBroadcasts/transition?broadcastStatus=complete&id=${encodeURIComponent(id)}&part=status`);
    } catch (err) {
      // It ends by itself too (enableAutoStop), so it may be over already. A broadcast that never started is removed.
      if (/redundant/i.test(err.message)) return;
      await call(fetch, "YouTube live", `${YT}/liveBroadcasts?id=${encodeURIComponent(id)}&part=status`, { headers: { authorization: `Bearer ${await accessToken()}` } }).then(async ({ json }) => {
        const status = json && json.items && json.items[0] && json.items[0].status && json.items[0].status.lifeCycleStatus;
        if (status === "created" || status === "ready") {
          await call(fetch, "YouTube live", `${YT}/liveBroadcasts?id=${encodeURIComponent(id)}`, { method: "DELETE", headers: { authorization: `Bearer ${await accessToken()}` } });
        } else if (status && status !== "complete") throw err;
      });
    }
  };
  try {
    const stream = await post("liveStreams?part=snippet,cdn,contentDetails", {
      snippet: { title: `Learn Studio: ${title}`.slice(0, 128) },
      cdn: { ingestionType: "rtmp", resolution: "variable", frameRate: "variable" },
      contentDetails: { isReusable: false },
    });
    const streamId = idFrom("YouTube live", stream.id);
    const ingest = (stream.cdn && stream.cdn.ingestionInfo) || {};
    const url = ingest.rtmpsIngestionAddress || ingest.ingestionAddress;
    if (!url || !ingest.streamName) throw new Error("YouTube live: no address to send the stream to was returned.");
    const broadcast = await post("liveBroadcasts?part=snippet,status,contentDetails", {
      snippet: { title, description, scheduledStartTime: new Date(now()).toISOString() },
      status: { privacyStatus: privacy, selfDeclaredMadeForKids: !!madeForKids },
      // YouTube goes live when the stream arrives, and ends the broadcast when it stops.
      // With the monitor stream on, it would wait in "testing" first.
      contentDetails: { enableAutoStart: true, enableAutoStop: true, enableDvr: true, recordFromStart: true, monitorStream: { enableMonitorStream: false } },
    });
    id = idFrom("YouTube live", broadcast.id);
    await post(`liveBroadcasts/bind?id=${encodeURIComponent(id)}&streamId=${encodeURIComponent(streamId)}&part=id`);
    return { url, key: ingest.streamName, watchUrl: `https://www.youtube.com/watch?v=${id}`, end };
  } catch (err) {
    if (id) await end().catch(() => undefined);
    throw youtubeHelp(err);
  }
}

async function createFacebook({ fetch, accessToken, account }, { title, description, privacy }) {
  const headers = async () => ({ authorization: `Bearer ${await accessToken()}` });
  let json;
  try {
    ({ json } = await call(
      fetch,
      "Facebook live",
      `${GRAPH}/${encodeURIComponent(account.externalId)}/live_videos`,
      { method: "POST", headers: await headers(), body: form({ status: privacy === "private" ? "UNPUBLISHED" : "LIVE_NOW", title, description }) },
      { commit: true }
    ));
  } catch (err) {
    if (/permission|publish_video|\(#200\)|\(#10\)/i.test(err.message)) {
      err.message = `${err.message} A Page needs at least 100 followers and an account at least 60 days old, and the account must be connected with live streaming turned on.`;
    }
    throw err;
  }
  const id = idFrom("Facebook live", json && json.id, true);
  const end = async () => {
    await call(fetch, "Facebook live", `${GRAPH}/${encodeURIComponent(id)}`, { method: "POST", headers: await headers(), body: form({ end_live_video: "true" }) });
  };
  const url = json.secure_stream_url;
  if (typeof url !== "string" || !url.startsWith("rtmps://")) {
    await end().catch(() => undefined);
    throw new Error("Facebook live: no address to send the stream to was returned.");
  }
  return { url, key: "", watchUrl: `https://www.facebook.com/${account.externalId}/live_videos`, end };
}

const BROADCASTS = { youtube: createYouTube, facebook: createFacebook };

module.exports = { BROADCASTS };
