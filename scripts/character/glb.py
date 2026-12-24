"""A small glTF binary writer: skinned meshes with named blend shapes and textures.

Directions are stored as bytes and blend shape offsets as 16-bit numbers (KHR_mesh_quantization),
which halves the file.
"""
import io
import json
import struct

import numpy as np

FLOAT, I8, U8, I16, U16, U32 = 5126, 5120, 5121, 5122, 5123, 5125
_DTYPE = {FLOAT: np.float32, I8: np.int8, I16: np.int16, U8: np.uint8, U16: np.uint16, U32: np.uint32}


class Glb:
    def __init__(self, generator):
        self.bin = bytearray()
        self.doc = {
            "asset": {"version": "2.0", "generator": generator},
            "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [], "skins": [],
            "accessors": [], "bufferViews": [], "materials": [], "textures": [], "images": [],
            "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
            "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 33071}],
        }

    def _view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        view = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": len(data)}
        if target:
            view["target"] = target
        self.bin += data
        self.doc["bufferViews"].append(view)
        return len(self.doc["bufferViews"]) - 1

    def accessor(self, a, kind, comp=FLOAT, target=None, bounds=False, normalized=False, stride=None):
        a = np.ascontiguousarray(a, dtype=_DTYPE[comp])
        acc = {"bufferView": self._view(a.tobytes(), target), "componentType": comp, "count": len(a), "type": kind}
        if stride:
            self.doc["bufferViews"][-1]["byteStride"] = stride
        if normalized:
            acc["normalized"] = True
        if bounds:
            acc["min"], acc["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.doc["accessors"].append(acc)
        return len(self.doc["accessors"]) - 1

    def sparse(self, a, comp, bounds=False):
        """A blend shape's offsets from -1 to 1: only the vertices that move are stored."""
        a = np.round(np.clip(a, -1, 1) * np.iinfo(_DTYPE[comp]).max).astype(_DTYPE[comp])
        idx = np.flatnonzero(np.abs(a).max(1) > 0)
        if len(idx) == 0:
            idx = np.array([0])
        acc = {
            "componentType": comp, "normalized": True, "count": len(a), "type": "VEC3",
            "sparse": {
                "count": len(idx),
                "indices": {"bufferView": self._view(idx.astype(np.uint16).tobytes()), "componentType": U16},
                "values": {"bufferView": self._view(a[idx].tobytes())},
            },
        }
        if bounds:
            acc["min"], acc["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.doc["accessors"].append(acc)
        return len(self.doc["accessors"]) - 1

    def material(self, name, image=None, color=(1, 1, 1), rough=0.85, double=False, metal=0):
        pbr = {"baseColorFactor": [*color, 1], "metallicFactor": metal, "roughnessFactor": rough}
        if image is not None:
            buf = io.BytesIO()
            image.save(buf, "JPEG", quality=92, subsampling=0)
            self.doc["images"].append({"mimeType": "image/jpeg", "bufferView": self._view(buf.getvalue())})
            self.doc["textures"].append({"sampler": 0, "source": len(self.doc["images"]) - 1})
            pbr["baseColorTexture"] = {"index": len(self.doc["textures"]) - 1}
        self.doc["materials"].append({"name": name, "pbrMetallicRoughness": pbr, "doubleSided": double})
        return len(self.doc["materials"]) - 1

    def skeleton(self, bones):
        """`bones`: name -> (parent or None, world position). Bones have no rest rotation."""
        self.bone_ids = {}
        for name, (parent, pos) in bones.items():
            base = np.zeros(3) if parent is None else np.array(bones[parent][1])
            self.doc["nodes"].append({"name": name, "translation": (np.array(pos) - base).tolist()})
            i = len(self.doc["nodes"]) - 1
            self.bone_ids[name] = i
            if parent is None:
                self.doc["scenes"][0]["nodes"].append(i)
                root = i
            else:
                self.doc["nodes"][self.bone_ids[parent]].setdefault("children", []).append(i)
        inv = np.zeros((len(bones), 16), np.float32)
        for k, (_, pos) in enumerate(bones.values()):
            m = np.eye(4)
            m[:3, 3] = -np.array(pos)
            inv[k] = m.T.ravel()
        self.order = {n: k for k, n in enumerate(bones)}
        self.doc["skins"].append({"joints": [self.bone_ids[n] for n in bones], "skeleton": root, "inverseBindMatrices": self.accessor(inv, "MAT4")})

    def mesh(self, name, pos, nrm, tri, weights, material, uv=None, color=None, morphs=None):
        """`weights`: bone name -> per-vertex weight. `morphs`: name -> (position, normal) offsets."""
        names = list(weights)
        w = np.stack([np.broadcast_to(weights[n], len(pos)) for n in names], 1).astype(float)
        if w.shape[1] < 4:
            w = np.pad(w, ((0, 0), (0, 4 - w.shape[1])))
            names += [names[0]] * (4 - len(names))
        top = np.argsort(-w, axis=1)[:, :4]
        w = np.take_along_axis(w, top, 1)
        w /= w.sum(1, keepdims=True)
        q = np.round(w * 255).astype(int)
        q[:, 0] += 255 - q.sum(1)
        joints = np.array([self.order[n] for n in names])[top]
        joints[q == 0] = 0
        assert len(pos) < 65536, name
        attrs = {
            "POSITION": self.accessor(pos, "VEC3", target=34962, bounds=True),
            "NORMAL": self.accessor(np.c_[np.round(nrm * 127), np.zeros(len(nrm))], "VEC3", I8, 34962, normalized=True, stride=4),
            "JOINTS_0": self.accessor(joints, "VEC4", U8, 34962),
            "WEIGHTS_0": self.accessor(q, "VEC4", U8, 34962, normalized=True),
        }
        if uv is not None:
            attrs["TEXCOORD_0"] = self.accessor(uv, "VEC2", target=34962)
        if color is not None:
            attrs["COLOR_0"] = self.accessor(np.c_[np.clip(color, 0, 1) * 255, np.full(len(pos), 255)].round(), "VEC4", U8, 34962, normalized=True)
        prim = {"attributes": attrs, "indices": self.accessor(tri.ravel(), "SCALAR", U16, 34963), "material": material}
        mesh = {"name": name, "primitives": [prim]}
        if morphs:
            prim["targets"] = [{"POSITION": self.sparse(p, I16, True), "NORMAL": self.sparse(n, I8)} for p, n in morphs.values()]
            mesh["weights"] = [0] * len(morphs)
            mesh["extras"] = {"targetNames": list(morphs)}
        self.doc["meshes"].append(mesh)
        self.doc["nodes"].append({"name": name, "mesh": len(self.doc["meshes"]) - 1, "skin": 0})
        self.doc["scenes"][0]["nodes"].append(len(self.doc["nodes"]) - 1)

    def write(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.doc["buffers"] = [{"byteLength": len(self.bin)}]
        doc = {k: v for k, v in self.doc.items() if v != []}
        js = json.dumps(doc, separators=(",", ":")).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(self.bin)))
            f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            f.write(struct.pack("<II", len(self.bin), 0x004E4942) + bytes(self.bin))
