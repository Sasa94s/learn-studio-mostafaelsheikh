"""Checks that the labels mean what the app thinks they mean, and that the pieces fit together."""

import re
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import torch
from tracker.evaluate import score
from tracker.finder import FinderNet
from tracker.finder_pick import GRID, nearest, pick, pick_all
from tracker.finder_pick import SIZE as SIDE
from tracker.hand import MARKS, Hand
from tracker.hand_finder import cut
from tracker.hand_finder_test import match
from tracker.hand_follow import Follower
from tracker.hand_gestures import _nearest
from tracker.hand_look import VIEWS, fits, kept_out, see
from tracker.hand_synth import HandMaker
from tracker.hand_train import cut_off, look_again, nudge, rough, smear, widen
from tracker.hand_video import follow_stats
from tracker.head import Head, rotation
from tracker.labels import HEAD, INDEX, POINT_MIRROR, POINTS, SHAPES, mirror_index
from tracker.model import FaceNet, HandNet
from tracker.realphotos import crop, errors, paired
from tracker.synth import FACES, SIZE, VISEMES, FaceMaker, sample_expression
from tracker.train import seen_again

APP = Path(__file__).resolve().parents[3] / "frontend" / "src" / "lib" / "avatars" / "animationScript.ts"


@pytest.fixture(scope="module")
def maker():
    return FaceMaker()


def one(**kw):
    x = np.zeros(len(SHAPES), np.float32)
    for k, v in kw.items():
        x[INDEX[k]] = v
    return x


def test_names_match_the_app():
    block = re.search(r"ARKIT_BLENDSHAPES = \[(.*?)\]", APP.read_text(), re.S).group(1)
    assert set(re.findall(r'"(\w+)"', block)) | {"tongueOut"} == set(SHAPES)


def test_every_shape_moves_the_head():
    h = Head()
    still = {s for s, d in zip(SHAPES, h.shapes) if np.abs(d).max() < 1e-4}
    assert not still


def test_left_is_the_persons_left(maker):
    h = maker.head
    who = np.zeros(h.identity_dim, np.float32)
    move = np.abs(h.vertices(who, one(eyeBlinkLeft=1)) - h.vertices(who, one())).sum(1)
    assert h.template[move > 1e-4][:, 0].min() > 0  # +x is the person's left
    # Looking left turns both pupils to the person's left.
    pupils = h.groups["pupils"] > 0.5
    look = h.vertices(who, one(eyeLookOutLeft=1, eyeLookInRight=1))[pupils] - h.vertices(who, one())[pupils]
    assert look[:, 0].min() > 0.001


def test_head_signs_match_head_channels():
    # As headChannels reads them: pitch = asin(-r12), yaw = atan2(r02, r22), roll = atan2(r10, r11).
    r = rotation(0.2, -0.4, 0.1)
    assert np.allclose([np.arcsin(-r[1, 2]), np.arctan2(r[0, 2], r[2, 2]), np.arctan2(r[1, 0], r[1, 1])], [0.2, -0.4, 0.1], atol=1e-6)
    assert HEAD == ["pitch", "yaw", "roll"]
    assert rotation(0.3, 0, 0)[1, 2] < 0  # a nod points the face down


def test_same_seed_same_picture(maker):
    a, b = (maker.make(np.random.default_rng(5)) for _ in range(2))
    assert a.image.shape == (SIZE, SIZE, 3) and np.array_equal(a.image, b.image) and np.array_equal(a.shapes, b.shapes)


def test_size_changes_detail_not_labels(maker):
    a, b = maker.make(np.random.default_rng(5)), FaceMaker(maker.head, size=256).make(np.random.default_rng(5))
    assert b.image.shape == (256, 256, 3) and np.array_equal(a.shapes, b.shapes) and np.array_equal(a.pose, b.pose)
    assert np.abs(a.points - b.points).max() < 0.01


def test_person_is_not_mirrored_in_the_picture(maker):
    s = maker.make(np.random.default_rng(1), one(), np.zeros(maker.head.identity_dim, np.float32), np.zeros(3), plain=True)
    x = maker.head.landmarks(maker.head.template)[:, 0]
    assert s.points.shape == (POINTS, 2) and np.corrcoef(x, s.points[:, 0])[0, 1] > 0.95  # the person's left is on the right of the picture


def test_expressions_stay_in_range_and_visemes_are_known():
    rng = np.random.default_rng(0)
    x = np.stack([sample_expression(rng) for _ in range(500)])
    assert x.min() >= 0 and x.max() <= 1
    assert (x[:, INDEX["mouthClose"]] <= x[:, INDEX["jawOpen"]] + 1e-6).all()
    assert all(k in INDEX for v in VISEMES.values() for k in v)


def test_mirror_is_its_own_inverse():
    m = mirror_index()
    assert (m[m] == np.arange(len(m))).all() and m[INDEX["eyeBlinkLeft"]] == INDEX["eyeBlinkRight"]


def test_landmark_mirror_matches_the_head():
    p = Head().landmarks(Head().template)
    assert np.abs(p[POINT_MIRROR] * (-1, 1, 1) - p).max() < 0.004


def test_tongue_is_visible_when_asked_for():
    rng = np.random.default_rng(0)
    x = np.stack([sample_expression(rng) for _ in range(500)])
    out = x[:, INDEX["tongueOut"]] > 0.05
    assert out.mean() > 0.05 and (x[out, INDEX["jawOpen"]] >= 0.12).all()


def test_network_shapes():
    s, p, m = FaceNet(points=7, width=0.5).eval()(torch.rand(2, 3, SIZE, SIZE))
    assert s.shape == (2, len(SHAPES)) and p.shape == (2, 3) and m.shape == (2, 7, 2)
    assert 0 <= s.min() and s.max() <= 1


def test_score_forgives_scale_but_not_blindness():
    rng = np.random.default_rng(0)
    t = rng.random((400, 2))
    r, err = score(np.stack([t[:, 0] * 0.3 + 0.1, np.zeros(400)], 1), t)
    assert r[0] > 0.999 and err[0] < 1e-6 and r[1] == 0 and err[1] > 0.2


def test_scene_box_is_where_the_face_is(maker):
    boxes = np.stack([maker.scene(np.random.default_rng(i))[1] for i in range(40)])
    there = boxes[..., 2] > 0
    assert boxes.shape == (40, FACES, 3) and 0.6 < there.any(1).mean() < 0.95 and there.sum(1).max() > 2
    assert boxes[there, 2].min() > 0.04 and boxes[there, 2].max() < 0.85
    assert (boxes[there, :2] > 0).all() and (boxes[there, :2] < 1).all()


def test_finder_answer_is_read_in_picture_units():
    grid = np.full((1, 4, GRID, GRID), -9.0)
    grid[0, :, 3, 10] = (4, 0.5, 0.25, np.log(0.3))
    sure, x, y, side = pick(grid)[0]
    assert sure > 0.95 and np.allclose([x, y, side], [10.5 / GRID, 3.25 / GRID, 0.3])
    assert FinderNet().eval()(torch.rand(2, 3, SIDE, SIDE)).shape == (2, 4, GRID, GRID)


def test_finder_counts_each_face_once():
    grid = np.full((1, 4, GRID, GRID), -9.0)
    grid[0, :, 3, 10] = (4, 0.5, 0.5, np.log(0.2))
    grid[0, :, 3, 11] = (2, 0.1, 0.5, np.log(0.2))  # the same face, seen by the next cell
    grid[0, :, 18, 5] = (3, 0.5, 0.5, np.log(0.1))
    found = pick_all(grid)[0]
    assert found.shape == (2, 4) and found[0, 0] > found[1, 0]
    grid[0, 3, 18, 5] = np.log(0.5)
    assert np.isclose(nearest(grid)[3], 0.5)  # the larger one is followed, though it is less sure


def test_real_photo_errors_are_in_percent_of_the_eye_distance():
    t = np.array([[40, 80], [60, 80], [50, 78], [50, 82], [30, 38], [30, 42], [70, 38], [70, 42]], float)
    e = errors(t, t + (4, 0))
    assert np.allclose([e["lipOpening"], e["lipPoints"]], [0, 10])
    got = t.copy()
    got[3, 1] += 2
    assert np.isclose(errors(t, got)["lipOpening"], 5)


def test_a_side_wins_only_when_it_is_clear():
    rng = np.random.default_rng(0)
    a = rng.random(200)
    assert paired(a, a + 1)["winner"] == "ours" and paired(a + 1, a)["winner"] == "mediapipe"
    assert paired(a, a[::-1])["winner"] == "tie"


def test_crop_puts_the_middle_in_the_middle():
    img = np.zeros((400, 600, 3), np.uint8)
    img[195:205, 295:305] = 255
    for size in (64, 128, 500):
        y, x = np.nonzero(crop(img, np.array([299.5, 199.5]), 400, size)[..., 0] > 60)
        assert abs(x.mean() - size / 2) < 1.5 and abs(y.mean() - size / 2) < 1.5


def test_a_closed_mouth_is_labelled_closed():
    h = Head()
    p = h.landmarks(h.template)
    gap, eyes = np.linalg.norm(p[62] - p[66]), np.linalg.norm(p[68] - p[69])
    assert gap / eyes < 0.02


def test_a_second_look_moves_picture_points_and_head_together():
    torch.manual_seed(0)
    x = torch.zeros(6, 3, 128, 128)
    x[:, :, 30:33, 80:83] = 1
    points = torch.tensor([[[81.5 / 128, 31.5 / 128]]]).repeat(6, 1, 1)
    y, pose, moved, (turn, move) = seen_again(x, torch.zeros(6, 3), points)
    y = (y - 0.3).clamp(0)[:, 0]
    at = (torch.arange(128) + 0.5) / 128
    seen = torch.stack([(y.sum(1) * at).sum(1), (y.sum(2) * at).sum(1)], 1) / y.sum((1, 2))[:, None]
    assert (seen - moved[:, 0]).abs().max() < 0.004
    assert ((moved - move) @ turn + 0.5 - points).abs().max() < 1e-5
    # A head drawn with that roll points the same way as the tilted picture.
    for p, t, z in zip(pose, turn, turn.det().sqrt()):
        up = torch.from_numpy(rotation(*p.numpy()))[:2, 1] * torch.tensor([1.0, -1.0])
        assert torch.allclose(t @ torch.tensor([0.0, -1.0]) / z, up, atol=1e-5) and p[:2].abs().max() < 1e-5


def test_the_lips_of_a_closed_mouth_meet():
    face = FaceMaker(size=64).make(np.random.default_rng(3), arkit=np.zeros(52, np.float32), pose=np.zeros(3), plain=True)
    assert np.allclose(face.points[61:64], face.points[[67, 66, 65]], atol=1e-5)


def test_a_hand_bends_and_its_points_follow():
    hand = Hand()
    flat, open_ = hand.pose(np.zeros((5, 3)), np.zeros(5), np.zeros(2))
    marked = hand.joints.copy()
    for i, to, part in MARKS:
        marked[i] += part * (hand.joints[to] - hand.joints[i])
    assert np.allclose(flat, hand.template, atol=1e-6) and np.allclose(open_, marked, atol=1e-6)
    assert np.allclose(open_[[2, 5, 9, 13, 17]], hand.joints[[2, 5, 9, 13, 17]], atol=1e-6)
    bend = np.zeros((5, 3))
    bend[1:] = 1.4, 1.5, 0.9
    _, fist = hand.pose(bend, np.zeros(5), np.zeros(2))
    reach = lambda p, i: np.linalg.norm(p[i] - p[0])  # noqa: E731
    for tip in (8, 12, 16, 20):
        assert reach(fist, tip) < 0.7 * reach(open_, tip)
        assert (fist[tip] - open_[tip]) @ hand.palm > 0  # toward the palm, not backward


def test_hand_points_stay_on_the_hand_in_a_mirror():
    x = torch.rand(4, 3, 128, 128)
    p = torch.rand(4, 21, 3)
    _, again = look_again(x, p)
    size = lambda q: (q[:, 1:] - q[:, :1]).norm(dim=2)  # noqa: E731
    ratio = size(again) / size(p)
    assert torch.allclose(ratio, ratio[:, :1].expand_as(ratio), atol=1e-4)  # depth grew as much as the rest
    points, left = HandNet().eval()(x)
    assert points.shape == (4, 21, 3) and left.shape == (4,) and (points[:, 0, 2] == 0).all()


def test_hand_pictures_come_with_21_points():
    img, points, left = HandMaker(64).make(np.random.default_rng(1))
    assert img.shape == (64, 64, 3) and points.shape == (21, 3) and points[0, 2] == 0 and isinstance(left, bool)
    assert (points[:, :2] > -0.2).all() and (points[:, :2] < 1.2).all()


def test_a_wider_hand_network_starts_where_the_narrow_one_was():
    small, big = HandNet(0.5).eval(), HandNet(0.8).eval()
    old = small.state_dict()
    big.load_state_dict({k: widen(old[k], v) for k, v in big.state_dict().items()})
    x = torch.rand(2, 3, 128, 128)
    with torch.no_grad():
        assert all(torch.allclose(a, b, atol=1e-4) for a, b in zip(small(x), big(x)))


def test_turned_and_mirrored_looks_give_the_same_place():
    class Dot:
        def run(self, _, feed):
            x = feed["image"][:, 0]
            at = np.array([np.unravel_index(i.argmax(), i.shape)[::-1] for i in x]) + 0.5
            p = np.zeros((len(x), 21, 3))
            p[..., :2] = at[:, None] / 128
            return p, np.ones(len(x))

    img = np.zeros((200, 200, 3), np.uint8)
    img[88:93, 108:113] = 255
    p, left, _ = see(Dot(), img, [(np.array([100.0 + 80 * m[0], 100.0 + 80 * m[1]]), 80 * s, a, f) for m, s, a, f in VIEWS])
    assert np.abs(p - (110, 90)).max() < 4
    assert left.tolist() == [-1 if f else 1 for *_, f in VIEWS]  # a right hand in the mirror is a left one


def test_a_gesture_says_which_fingers_are_up():
    p = np.zeros((21, 3))
    p[[6, 10, 14, 18], 1], p[[8, 12, 16, 20], 1] = 1, (1.5, 1.5, 0.7, 0.7)
    assert fits(p, "peace") and fits(p, "no_gesture") and not fits(p, "palm") and not fits(p, "one")


def test_roughened_photos_stay_pictures():
    x = rough(torch.rand(6, 3, 160, 160))
    assert x.shape == (6, 3, 160, 160) and (x >= 0).all() and (x <= 1).all()


def test_the_hand_in_the_box_is_scored_and_no_other():
    hand = lambda x: [SimpleNamespace(x=x, y=0.5)] * 21  # noqa: E731
    side = lambda s: [SimpleNamespace(category_name=s)]  # noqa: E731
    found = SimpleNamespace(hand_landmarks=[hand(0.9), hand(0.55)], handedness=[side("Left"), side("Right")])
    points, name = _nearest(found, (200, 100), np.array([100, 50]), 60)
    assert name == "Right" and np.allclose(points, (110, 50))
    assert _nearest(found, (200, 100), np.array([10, 50]), 60) is None


def test_some_people_stay_out_of_training():
    out = np.mean([kept_out(f"person {i}") for i in range(3000)])
    assert 0.07 < out < 0.13


def test_a_cut_photo_keeps_its_hands_in_place():
    boxes = np.array([[0.1, 0.2, 0.1, 0.2], [0.7, 0.6, 0.2, 0.1]])  # of a photo of 400 x 200
    whole = np.array([[60, 60], [320, 130]])
    for seed in range(40):
        middle, side, hands = cut(np.random.default_rng(seed), (400, 200), boxes)
        back = (hands[:, :2] - 0.5) * side + middle
        assert len(hands) < 3 and all(np.abs(whole - b).sum(1).min() < 1e-6 for b in back)
        assert (hands[:, :2] > -0.3).all() and (hands[:, :2] < 1.3).all()


def test_hands_found_and_seen_where_there_is_none():
    hands = np.array([[100, 100, 50], [300, 100, 50]], float)
    assert match(np.array([[110, 100, 40], [500, 100, 40]], float), hands) == (1, 1)
    assert match(np.zeros((0, 3)), hands) == (0, 0)


def test_a_hand_is_followed_and_forgotten(monkeypatch):
    shape = np.random.default_rng(0).uniform(-20, 20, (21, 2))
    places = {"now": np.array([[100.0, 100, 40, 0.5]])}
    monkeypatch.setattr("tracker.hand_follow.find", lambda finder, img, sure: places["now"])
    for name in ("look", "read"):
        monkeypatch.setattr(f"tracker.hand_follow.{name}", lambda net, img, at, side, angle=0: (shape + at, 3.0))
    follow = Follower(None, None)
    assert follow(None) == []  # not sure enough of a new hand
    places["now"][0, 3] = 0.9
    assert len(follow(None)) == 1
    places["now"] = np.array([[108.0, 100, 40, 0.5]])
    assert len(follow(None)) == 1 and follow.hands[0].left  # but of one that was there
    places["now"] = np.zeros((0, 4))
    assert [len(follow(None)) for _ in range(4)] == [0] * 4 and not follow.hands  # missed, then gone


def test_shaking_is_what_leaves_the_straight_way():
    p = np.random.default_rng(0).uniform(0, 100, (21, 2))
    still = follow_stats([[(p + i * 3, True)] for i in range(6)])
    assert still["shake"] < 1e-9 and still["lost_for_a_moment"] == 0 and still["hands"] == 4
    gap = follow_stats([[(p, True)], [], [(p, True)], [(p, False)], [(p, True)]])
    assert gap["lost_for_a_moment"] == 0.5 and gap["side_changed"] == 0.5


def test_a_hand_that_moved_while_the_shutter_was_open_keeps_its_middle():
    torch.manual_seed(0)
    x = torch.zeros(64, 1, 96, 96)
    x[:, :, 44:52, 44:52] = 1
    out = smear(x, 1.0, 0.3)
    at = torch.arange(96.0)
    for axis in (2, 3):
        mass = out.sum(dim=(1, 5 - axis))
        assert ((mass * at).sum(1) / mass.sum(1) - 47.5).abs().max() < 0.2
    assert (out.amax((1, 2, 3)) < 0.9).float().mean() > 0.5 and torch.equal(smear(x, 0.0, 0.3), x)


def test_a_nudged_picture_takes_its_points_along():
    torch.manual_seed(0)
    x = torch.zeros(16, 3, 96, 96)
    x[:, :, 20:24, 60:64] = 1
    out, turn, go = nudge(x)
    want = (torch.tensor([62.0, 22.0]) / 96 - 0.5) @ turn + go
    mass = (out.mean(1) > 0.4).float()
    at = (torch.arange(96.0) + 0.5) / 96
    got = torch.stack([(mass.sum(1) * at).sum(1), (mass.sum(2) * at).sum(1)], 1) / mass.sum((1, 2))[:, None]
    assert (got - want).abs().max() < 0.01 and (want - torch.tensor([62.0, 22.0]) / 96).abs().max() > 0.01


def test_a_hand_that_leaves_the_picture_is_black_past_the_edge():
    torch.manual_seed(0)
    flat = 0.2 + 0.6 * torch.rand(200, 21, 2)
    out, seen = cut_off(torch.ones(200, 1, 64, 64), flat, 1.0)
    dark = (out[:, 0] == 0).float().mean((1, 2))
    assert dark.min() > 0.15 and dark.max() < 0.7
    # Rows are cut at the bottom more often than anything else.
    assert ((out[:, 0, -1] == 0).all(1) & (out[:, 0, 0] == 1).all(1)).float().mean() > 0.5
    moved = (seen != flat).any(2).any(1)
    assert 0.35 < moved.float().mean() < 0.65
    for k in torch.nonzero(moved)[:20, 0]:
        at = (seen[k] * 64).floor().long().clamp(1, 62)
        near = [out[k, 0, y - 1 : y + 2, x - 1 : x + 2].max() for x, y in at]
        assert min(near) == 1  # every framed point can be seen
    same, free = cut_off(torch.ones(5, 1, 64, 64), flat[:5], 0.0)
    assert same.min() == 1 and torch.equal(free, flat[:5])
