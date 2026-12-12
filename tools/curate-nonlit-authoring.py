"""Compile a private, reviewed selection. Source files are read as data only."""
import argparse
import hashlib
import json
from pathlib import Path


def compile_units(root):
    folder = root / 'authoring'
    selections = json.loads((folder / 'reviewed.json').read_text())
    catalog = json.loads((root / 'catalog.json').read_text())
    items = {m['id']: m for m in catalog['items']}
    seen = set()
    for unit in selections['units']:
        ident = unit['id']
        source = items[unit['source_id']]
        if not ident or ident in seen or source['disposition'] != 'included':
            raise ValueError(f'重复编号或原件不可用 {ident}')
        seen.add(ident)
        text = (root / 'texts' / (source['id'] + '.txt')).read_text()
        quote = unit['quote']
        if not quote.strip() or ('source_start' not in unit and text.count(quote) != 1):
            raise ValueError(f'原句不存在或需指定位置 {ident}')
        pos = unit.get('source_start', len(text[:text.index(quote)].encode('utf-16-le')) // 2)
        raw = quote.encode('utf-16-le')
        if pos < 0 or text.encode('utf-16-le')[2*pos:2*pos+len(raw)] != raw:
            raise ValueError(f'原文定位失效 {ident}')
        digest = hashlib.sha256(quote.encode()).hexdigest()
        if unit.get('quote_sha256', digest) != digest:
            raise ValueError(f'复核摘录变更 {ident}')
        unit.update(source_name=source['name'], source_start=pos, quote_sha256=digest)
    if not seen:
        raise ValueError('未提供复核单元')
    selections['schema_version'] = 'nonlit-writing-units/2'
    temp = folder / 'writing-units.tmp'
    temp.write_text(json.dumps(selections, ensure_ascii=False, indent=2)+'\n')
    temp.replace(folder / 'writing-units.json')
    print(len(seen), 'units from', len({u['source_id'] for u in selections['units']}), 'sources')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('library', type=Path)
    compile_units(parser.parse_args().library)
