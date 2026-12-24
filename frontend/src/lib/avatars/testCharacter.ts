/** Loads the studio's own character for tests that measure its real mesh. Not used by the app. */
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { ARKIT_BLENDSHAPES } from "./animationScript";
import { TONGUE_SHAPES, rigModel } from "./rigPose";

/** The character without its pictures, which Node cannot decode. */
export async function loadCharacter(): Promise<ReturnType<typeof rigModel>> {
  const file = readFileSync("public/brand-kit/derived/models/studio-cartoon.glb");
  const size = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + size).toString());
  delete json.images;
  delete json.textures;
  delete json.samplers;
  for (const material of json.materials) {
    delete material.pbrMetallicRoughness.baseColorTexture;
    delete material.normalTexture;
  }
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const head = Buffer.from(file.subarray(0, 20));
  const rest = file.subarray(20 + size);
  head.writeUInt32LE(20 + padded.length + rest.length, 8);
  head.writeUInt32LE(padded.length, 12);
  const all = new Uint8Array(Buffer.concat([head, padded, rest]));
  const model = await new GLTFLoader().parseAsync(all.buffer, "");
  return rigModel(model.scene, [...ARKIT_BLENDSHAPES, ...TONGUE_SHAPES]);
}
