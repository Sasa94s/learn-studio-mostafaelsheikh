"""Checks that the labels mean what the app thinks they mean, and that the pieces fit together."""

import re
from pathlib import Path

import numpy as np
import pytest
import torch

from tracker.evaluate import score
from tracker.head import Head, rotation
from tracker.labels import HEAD, INDEX, POINT_MIRROR, POINTS, SHAPES, mirror_index
from tracker.model import FaceNet
from tracker.synth import SIZE, VISEMES, FaceMaker, sample_expression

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
