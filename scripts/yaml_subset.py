"""Small YAML subset parser (stdlib only) for the data/*.yml files.

Handles the shapes used by this project:
  * block mappings:  key: value   /   key:   (child block on indented lines)
  * block sequences: - value      /   - key: value   (mapping items with continuations)
  * lists under a key: key:\n  - item1\n  - item2   (list items at the same indent as the key)
  * flow sequences/mappings inline:  [{a: 1}, {b: 2}]
  * quoted / unquoted scalars, booleans, integers, floats, trailing comments

This is intentionally a subset, not a full YAML parser. It is used by the
Python backup server and the static fallback-page renderer so neither depends
on PyYAML being installed.
"""

import re


def _strip_comment(line):
    """Remove a trailing YAML comment unless it is inside quotes."""
    in_single = in_double = False
    for i, ch in enumerate(line):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            return line[:i]
    return line


def _unwrap_scalar(text):
    text = text.strip()
    if not text:
        return None
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ("'", '"'):
        quote = text[0]
        inner = text[1:-1]
        if quote == '"':
            inner = (inner.replace('\\"', '"').replace("\\n", "\n")
                       .replace("\\t", "\t").replace("\\\\", "\\"))
        return inner
    low = text.lower()
    if low in ("true", "yes", "on"):
        return True
    if low in ("false", "no", "off"):
        return False
    if low in ("null", "~", ""):
        return None
    if re.fullmatch(r"-?\d+", text):
        return int(text)
    if re.fullmatch(r"-?\d+\.\d+", text):
        return float(text)
    return text


def _parse_flow_mapping(text):
    """Parse {a: 1, b: 'two'} into a dict (one level, no nested values)."""
    text = text.strip()
    if not (text.startswith("{") and text.endswith("}")):
        return None
    inner = text[1:-1].strip()
    result = {}
    if not inner:
        return result
    parts, current, in_single, in_double = [], [], False, False
    for ch in inner:
        if ch == "'" and not in_double:
            in_single = not in_single
            current.append(ch)
        elif ch == '"' and not in_single:
            in_double = not in_double
            current.append(ch)
        elif ch == "," and not in_single and not in_double:
            parts.append("".join(current).strip())
            current = []
        else:
            current.append(ch)
    if current or parts:
        parts.append("".join(current).strip())
    for part in parts:
        part = part.strip()
        if not part:
            continue
        if ":" in part:
            key, _, value = part.partition(":")
            result[_unwrap_scalar(key)] = _unwrap_scalar(value.strip())
        else:
            result[_unwrap_scalar(part)] = None
    return result


def _indent(line):
    return len(line) - len(line.lstrip(" "))


def parse_yaml(text):
    """Parse a subset of YAML into Python objects (list or dict at root)."""
    raw_lines = text.split("\n")
    lines = []
    for line in raw_lines:
        line = _strip_comment(line)
        if line.strip() or lines:
            lines.append(line)
    if not lines:
        return None

    ents = [(_indent(line), line.strip()) for line in lines]
    node, _ = _parse_block(ents, 0, ents[0][0])
    return node


def _parse_block(ents, i, indent):
    if i >= len(ents):
        return None, i
    ei, ent = ents[i]
    if ei != indent:
        return None, i
    if ent.startswith("- "):
        return _parse_sequence(ents, i, indent)
    return _parse_mapping(ents, i, indent)


def _parse_sequence(ents, i, indent):
    """Parse a block sequence whose items are at `indent`."""
    result = []
    n = len(ents)
    while i < n:
        ei, ent = ents[i]
        if ei != indent or not ent.startswith("- "):
            break
        rest = ent[2:].strip()
        i += 1
        if rest == "":
            # The item is a block on the following indented line(s).
            if i < n and ents[i][0] > indent:
                item, i = _parse_block(ents, i, ents[i][0])
            else:
                item = None
            result.append(item)
        elif ":" in rest and not rest.lstrip().startswith("{"):
            # "- key: value" -> mapping item; inline entry + continuations.
            key, _, val = rest.partition(":")
            item = {_unwrap_scalar(key.strip()): _unwrap_scalar(val.strip())}
            item, i = _attach_mapping_continuations(ents, i, indent, item)
            result.append(item)
        else:
            fm = _parse_flow_mapping(rest)
            result.append(fm if fm is not None else _unwrap_scalar(rest))
    return result, i


def _attach_mapping_continuations(ents, i, base_indent, item):
    """Consume indented map entries (and nested lists) belonging to `item`."""
    n = len(ents)
    while i < n:
        ei, ent = ents[i]
        if ei <= base_indent:
            break
        if ent.startswith("- "):
            # A nested sequence whose items sit at the same indent as a
            # pending list key is handled by the caller; stop here.
            break
        key, _, val_raw = ent.partition(":")
        key = _unwrap_scalar(key.strip())
        val = _unwrap_scalar(val_raw.strip())
        if val_raw.strip() == "":
            # key with a block child. The child block begins on the next line
            # at whatever indent that line uses (>= key indent + 1).
            i += 1
            if i < n and ents[i][0] > base_indent:
                child_indent = ents[i][0]
                item[key], i = _parse_block(ents, i, child_indent)
            else:
                item[key] = None
        else:
            item[key] = val
            i += 1
    return item, i


def _parse_mapping(ents, i, indent):
    """Parse a block mapping whose entries are at `indent`."""
    result = {}
    n = len(ents)
    pending_key = None
    while i < n:
        ei, ent = ents[i]
        if ei != indent:
            break
        if ent.startswith("- "):
            # Nested sequence value for the most recent pending list key.
            if pending_key is not None:
                seq, i = _parse_sequence(ents, i, indent)
                result[pending_key] = seq
                pending_key = None
            else:
                break
            continue
        key, _, val_raw = ent.partition(":")
        key = _unwrap_scalar(key.strip())
        val = _unwrap_scalar(val_raw.strip())
        if val_raw.strip() == "":
            pending_key = key
            i += 1
        else:
            result[key] = val
            i += 1
    return result, i


def parse_file(path):
    with open(path, "r", encoding="utf-8") as handle:
        return parse_yaml(handle.read())
