#!/usr/bin/env python3
"""
Limpia y normaliza el Excel de vehículos del sistema anterior y escribe un CSV listo para importar.

Uso (solo librería estándar):
  python3 scripts/data-cleanup/clean-vehicles.py docs/Vehículos.xlsx docs/Clientes.limpio.csv docs/Ordendeservicio.xlsx docs/Vehículos.limpio.csv

- Las placas no vienen en el Excel de vehículos: se sacan de las órdenes de servicio, donde van entre corchetes
  al final del texto del vehículo ("… 2021 BLANCO [CX3119F]"). Se liga por VIN (o, si la orden no lo trae, por
  cliente + marca + modelo + año + color).

- Lee el .xlsx directamente (sin openpyxl).
- Liga cada vehículo con su cliente por nombre (contra el CSV de clientes ya limpio).
- Lo que no es válido no se pierde: pasa a la columna Notas y se reporta en la salida estándar.
"""
import collections
import csv
import re
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
T = '{%s}t' % NS['m']


def read_xlsx(path):
    z = zipfile.ZipFile(path)
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
            shared.append(''.join(t.text or '' for t in si.iter(T)))
    sheet = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
    rows = []
    for r in sheet.iter('{%s}row' % NS['m']):
        cells = {}
        for c in r.findall('m:c', NS):
            col = 0
            for ch in re.match('[A-Z]+', c.get('r')).group():
                col = col * 26 + ord(ch) - 64
            v, t = c.find('m:v', NS), c.get('t')
            if t == 'inlineStr':
                val = ''.join(x.text or '' for x in c.iter(T))
            elif v is None:
                continue
            else:
                val = shared[int(v.text)] if t == 's' else v.text
            cells[col - 1] = val
        if cells:
            rows.append([cells.get(i, '') for i in range(max(cells) + 1)])
    return rows


def squash(s):
    return re.sub(r'\s+', ' ', (s or '').strip())


def key(s):
    """Clave para comparar nombres: sin acentos, mayúsculas, espacios colapsados."""
    s = unicodedata.normalize('NFD', squash(s))
    return ''.join(c for c in s if not unicodedata.combining(c)).upper()


# ── Marca ──────────────────────────────────────────────────────────────────────
BRANDS = {
    'TOYOYA': 'Toyota', 'MINI COOPERS': 'Mini', 'DONGFENG DFAC': 'Dongfeng', 'MERCEDES BENZ': 'Mercedes-Benz',
    'NAVISTAR INTERNATIONAL': 'International', 'FCA': 'Ram', 'MG': 'MG', 'BMW': 'BMW', 'GMC': 'GMC', 'JAC': 'JAC',
    'RAM': 'Ram', 'KIA': 'Kia', 'SEAT': 'Seat',
}
# Marcas escritas con dos (Chrysler Dodge, Chrysler Jeep): se decide por el modelo.
MODEL_BRAND = {'CHEROKEE': 'Jeep', 'COMPAS': 'Jeep', 'RAM': 'Ram', 'ATTITUDE': 'Dodge', 'VOYAGER': 'Dodge'}


def brand_of(raw, model_raw):
    b = key(raw)
    first = key(model_raw).split(' ')[0] if model_raw.strip() else ''
    if b in ('CHRYSLER DODGE', 'CHRYSLER JEEP'):
        return MODEL_BRAND.get(first, 'Chrysler')
    if first == 'RAM' and b in ('DODGE', 'CHRYSLER'):  # las pickups RAM ya son marca propia
        return 'Ram'
    return BRANDS.get(b) or ' '.join(w.capitalize() for w in b.split(' '))


# ── Modelo y versión ───────────────────────────────────────────────────────────
# Modelos de varias palabras (o con número): lo que sigue ya es versión.
MULTI = [
    'GRAND CHEROKEE', 'GRAND I10', 'MIRAGE G4', 'TOWN AND COUNTRY', 'ENCORE GX', 'LAND ROVER', 'FIESTA IKON',
    'MINI COUNTRYMAN', 'CROSS GOLF', 'CAPTIVA SPORT', 'SPORT TRAC', 'ELF 300', 'RAM 4000', 'RAM 2500', 'RAM 1500', 'RAM 700',
    'MAZDA 2', 'MAZDA 3', 'MAZDA 6', 'PICK UP', 'RAV 4', 'GENERAL MOTOR SUBURBAN', 'MXJ MKX',
]
# Nombre final cuando el modelo escrito en el sistema anterior no es el comercial.
MODEL_NAME = {'RAV 4': 'RAV4', 'GENERAL MOTOR SUBURBAN': 'Suburban', 'MXJ MKX': 'MKX', 'PICK UP': 'Pick up'}
LOWER = {'AND'}
RENAME = {
    'F150': 'F-150', 'F350': 'F-350', 'CX3': 'CX-3', 'CX5': 'CX-5', 'CX7': 'CX-7', 'CX9': 'CX-9', 'CX30': 'CX-30',
    'CRV': 'CR-V', 'HRV': 'HR-V', 'BRV': 'BR-V',
}
UPPER = {'GX', 'GTI', 'CR-V', 'HR-V', 'BR-V', 'GL', 'XL7', 'ZS', 'X5M'}


def pretty(model):
    if model in MODEL_NAME:
        return MODEL_NAME[model]
    words = []
    for w in model.split(' '):
        if w in LOWER:
            words.append(w.lower())
            continue
        if w in UPPER or any(ch.isdigit() for ch in w):
            words.append(w)
        else:
            words.append('-'.join(part.capitalize() for part in w.split('-')))
    return ' '.join(words)


def split_model(brand, raw):
    """'COROLLA 4 PTA. LE MT 1.8L' → ('Corolla', '4 PTA. LE MT 1.8L')."""
    s = squash(raw).upper().strip(' .,')
    # Quita la marca repetida al inicio ("AUDI A4", "MITSUBISHI MIRAGE", "STELLANTIS PEUGEOT PARTNER", "FCA RAM 700").
    if s.startswith('DONGFENG'):
        return 'Captain', 'Chasis cabina 2.0L 1.6L'
    for prefix in (key(brand), 'STELLANTIS', 'FCA'):
        if prefix and s.startswith(prefix + ' ') and not (prefix == 'RAM' and s.startswith('RAM ')):
            s = s[len(prefix) + 1:].strip()
    s = re.sub(r'^PEUGEOT ', '', s)
    s = re.sub(r'^(F|CX)[- ]?(\d+)\b', lambda m: f'{m.group(1)}{m.group(2)}', s)  # F-150 → F150 para comparar
    # Mazda: "3 (IMPORTADO)..." y "2 SEDAN..." son el Mazda 3 y el Mazda 2.
    if brand == 'Mazda' and re.match(r'^\d\b', s):
        s = 'MAZDA ' + s
    if s.startswith('CHASIS CABINA'):
        return 'Chasis cabina', squash(s[len('CHASIS CABINA'):])
    if s.startswith('CHASIS'):
        return 'Chasis', squash(s[len('CHASIS'):])
    for m in sorted(MULTI, key=len, reverse=True):
        if s == m or s.startswith(m + ' '):
            return pretty(m), squash(s[len(m):])
    parts = s.split(' ', 1)
    parts[0] = parts[0].split('/')[0]  # "HIACE/VENTURY" → Hiace
    base = RENAME.get(parts[0], parts[0])
    return pretty(base), squash(parts[1] if len(parts) > 1 else '')


# Siglas de 4+ letras que se quedan en mayúsculas (las de 3 o menos letras y las que llevan números ya se respetan).
ACRONYMS = {
    'DOHC', 'SOHC', 'MPFI', 'SKYACTIV', 'XLT', 'GLS', 'GLX', 'LTZ', 'SXT', 'SLT', 'EXL', 'XLE', 'XRS', 'CVT', 'DSG', 'ABS',
    'SUV', 'MPV', 'AWD', 'FWD', 'TDI', 'TSI', 'HDI', 'DIN', 'SAE', 'LTD', 'MHEV', 'EFI', 'GLE', 'SEL', 'TRD', 'CKD',
}


def sentence_case(text):
    """El sistema anterior capturaba todo en mayúsculas: 'PICK UP DOBLE CABINA 2.7L' → 'Pick up doble cabina 2.7L'."""
    def word(w):
        letters = re.sub(r'[^A-ZÑ]', '', w)
        if letters in ('UP', 'DE', 'EN', 'Y'):
            return w.lower()
        if len(letters) <= 2 or any(ch.isdigit() for ch in w) or '/' in w or letters in ACRONYMS:
            return w
        return w.lower()
    out = ' '.join(word(w) for w in text.split(' '))
    return out[:1].upper() + out[1:]


def clean_version(v):
    v = squash(v).strip(' .,;')
    v = re.sub(r'\(\s*(IMPORTADO|IMP|NACIONAL)\s*\)', lambda m: m.group(1), v)
    return sentence_case(v)


# ── Color ──────────────────────────────────────────────────────────────────────
COLORS = {
    'BLANCO': 'Blanco', 'BLANCA': 'Blanco', 'BLACO': 'Blanco', 'GRIS': 'Gris', 'GRIS ME': 'Gris metálico',
    'ROJO': 'Rojo', 'ROJA': 'Rojo', 'AZUL': 'Azul', 'NEGRO': 'Negro', 'PLATA': 'Plata', 'VERDE': 'Verde',
    'BEIGE': 'Beige', 'CAFE': 'Café', 'AMARILLO': 'Amarillo', 'NARANJA': 'Naranja', 'CELESTE': 'Celeste', 'BRONCE': 'Bronce',
}

JUNK_ENGINE = re.compile(r'^(HECHO EN .*|NO APLICA|NA|N/A|SIN NUMERO|X|-)$', re.I)
DISPLACEMENT = re.compile(r'^\d(\.\d)?L\b', re.I)

VIN_OK = re.compile(r'^[A-HJ-NPR-Z\d]{17}$')


PLATES_OK = re.compile(r'^[A-Z\dÑ]{4,10}$')


def plates_from_orders(orders_xlsx, vehicles):
    """Devuelve {id del vehículo: placas} y un reporte. `vehicles` = [(id, cliente, vin normalizado, marca, modelo, año, color)]."""
    by_vin = {}
    for v in sorted(vehicles, key=lambda v: int(v[0]), reverse=True):  # si un VIN se repite, gana el primero capturado
        if v[2]:
            by_vin[v[2]] = v
    votes = {}  # id → Counter de placas
    report = {'orden sin vehículo': [], 'placas inválidas': []}
    orders = read_xlsx(orders_xlsx)
    h, orders = orders[0], orders[1:]
    ci, vi = h.index('Cliente - Nombre del cliente'), h.index('Vehículo')
    for r in orders:
        text = squash(r[vi])
        found = re.findall(r'\[([^\]]*)\]', text)
        if not found:
            continue
        plates = re.sub(r'[\s.-]', '', found[-1].upper())
        if not plates:
            continue
        if not PLATES_OK.match(plates):
            report['placas inválidas'].append((r[0], found[-1]))
            continue
        m = re.search(r'VIN\s+(\S+)', text)
        veh = by_vin.get(re.sub(r'[\s-]', '', m.group(1).upper())) if m else None
        if not veh:  # sin VIN en la orden: cliente + marca + modelo + año + color, solo si es único
            owner = key(r[ci])
            body = key(re.sub(r'\[[^\]]*\]', '', text))
            cands = [v for v in vehicles if key(v[1]) == owner and key(f'{v[3]} {v[4]}') in body and v[5] in body and key(v[6]) in body]
            veh = cands[0] if len(cands) == 1 else None
        if not veh:
            report['orden sin vehículo'].append((r[0], text[:60]))
            continue
        votes.setdefault(veh[0], collections.Counter())[plates] += 1
    return votes, report


def main(xlsx, customers_csv, orders_xlsx, out_csv):
    customers = {}
    with open(customers_csv, encoding='utf-8') as f:
        for c in csv.DictReader(f):
            customers[key(c['Nombre del cliente'])] = squash(c['Nombre del cliente'])

    raw = read_xlsx(xlsx)
    header, data = raw[0], raw[1:]
    cols = {h: i for i, h in enumerate(header)}
    get = lambda r, h: squash(r[cols[h]]) if cols[h] < len(r) else ''

    vehicles = []
    for r in data:
        owner = customers.get(key(get(r, 'Cliente - Nombre del cliente')))
        if owner:
            vehicles.append((r[0], owner, re.sub(r'[\s-]', '', get(r, 'VIN')).upper(), get(r, 'Marca'), get(r, 'Modelo'), get(r, 'Año'), get(r, 'Color')))
    votes, plates_report = plates_from_orders(orders_xlsx, vehicles)
    # Una placa solo puede ser de un vehículo: si dos la comparten, se queda con el que más órdenes la usó.
    best = {}
    for vid, c in votes.items():
        plate, n = c.most_common(1)[0]
        if plate not in best or n > best[plate][1]:
            best[plate] = (vid, n)
    plates_of = {vid: c.most_common(1)[0][0] for vid, c in votes.items() if best[c.most_common(1)[0][0]][0] == vid}

    out, report = [], {'sin cliente': [], 'VIN a notas': [], 'VIN repetido': [], 'color dudoso': [],
                       'placa compartida (a notas)': [], 'sin placas': []}
    seen_vin = {}
    for r in sorted(data, key=lambda r: int(r[0])):
        row_id = r[0]
        owner = customers.get(key(get(r, 'Cliente - Nombre del cliente')))
        if not owner:
            report['sin cliente'].append(row_id)
            continue
        notes = []

        brand = brand_of(get(r, 'Marca'), get(r, 'Modelo'))
        model, version = split_model(brand, get(r, 'Modelo'))
        version = clean_version(version)

        vin = re.sub(r'[\s-]', '', get(r, 'VIN')).upper()
        if vin and not VIN_OK.match(vin):
            report['VIN a notas'].append((row_id, vin))
            notes.append(f'VIN original: {get(r, "VIN")}')
            vin = ''
        elif vin in seen_vin:
            report['VIN repetido'].append((row_id, vin, seen_vin[vin]))
            notes.append(f'VIN repetido en otro vehículo: {vin}')
            vin = ''
        elif vin:
            seen_vin[vin] = row_id

        motor = get(r, 'Motor').upper()
        if motor and not JUNK_ENGINE.match(motor) and not DISPLACEMENT.match(motor):
            if re.fullmatch(r'[A-Z0-9-]{5,}', motor) and any(ch.isdigit() for ch in motor):
                notes.append(f'No. de motor: {motor}')
            else:
                version = squash(f'{version} {sentence_case(motor)}')

        color_raw = get(r, 'Color').upper()
        color = COLORS.get(color_raw, '')
        if color_raw and not color:
            report['color dudoso'].append((row_id, color_raw))

        plates = plates_of.get(row_id, '')
        if row_id in votes and not plates:
            lost = votes[row_id].most_common(1)[0][0]
            report['placa compartida (a notas)'].append((row_id, lost, 'se quedó con el vehículo id ' + best[lost][0]))
            notes.append(f'Placas capturadas en sus órdenes: {lost} (las mismas que otro vehículo; confirmar)')
        elif not plates:
            report['sin placas'].append(row_id)

        year = get(r, 'Año')
        out.append({
            'Cliente': owner,
            'No. económico': get(r, '# económico').upper(),
            'Placas': plates,
            'VIN': vin,
            'Marca': brand,
            'Modelo': model,
            'Año': year[:-2] if year.endswith('.0') else year,
            'Color': color,
            'Motor / versión': version[:60],
            'Notas': '\n'.join(notes),
        })

    with open(out_csv, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]))
        w.writeheader()
        w.writerows(out)

    report.update(plates_report)
    print(f'{len(data)} renglones → {len(out)} vehículos en {out_csv}')
    for k, v in report.items():
        print(f'{k}: {len(v)}', v[:12] if v else '')


if __name__ == '__main__':
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    main(*sys.argv[1:])
