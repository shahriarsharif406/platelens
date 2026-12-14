"""Benchmark PlateLens against scale-weighed plates.

Usage:  python eval/evaluate.py data/weighed.csv
CSV columns (export from the app, then fill the grams):
  pair_id,dish,share_before,share_after,grams_before,grams_after
Reports, honestly, on every row that has grams:
  - MAE in percentage points of "eaten" for: default k range, best single k (fitted), naive k=1
  - interval coverage: how often the true eaten % falls inside the [k=1.0 .. k=1.5] range
  - leave-one-out fitted k, so the fitted number is not graded on its own training data
"""
import csv, sys, math

def eaten_true(gb, ga):
    return 1 - ga / gb

def eaten_pred(sb, sa, k):
    r = max(0.0, sa / sb)
    return min(1.0, max(0.0, 1 - r ** k))

def load(path):
    rows = []
    with open(path, newline='') as f:
        for r in csv.DictReader(f):
            try:
                sb, sa = float(r['share_before']), float(r['share_after'])
                gb, ga = float(r['grams_before']), float(r['grams_after'])
            except (ValueError, KeyError):
                continue
            if sb <= 0 or gb <= 0:
                continue
            rows.append((r['pair_id'], r['dish'], sb, sa, gb, ga))
    return rows

def mae(rows, k):
    return 100 * sum(abs(eaten_pred(sb, sa, k) - eaten_true(gb, ga)) for _, _, sb, sa, gb, ga in rows) / len(rows)

def fit_k(rows):
    best = min((mae(rows, k / 100), k / 100) for k in range(50, 301, 5))
    return best[1]

def main():
    rows = load(sys.argv[1])
    n = len(rows)
    if n < 5:
        print(f'Only {n} usable rows. Need at least 5 (aim for 30+). Fill grams_before / grams_after.')
        return
    inside = sum(
        1 for _, _, sb, sa, gb, ga in rows
        if eaten_pred(sb, sa, 1.0) - 1e-9 <= eaten_true(gb, ga) <= eaten_pred(sb, sa, 1.5) + 1e-9)
    kfit = fit_k(rows)
    loo = []
    for i, row in enumerate(rows):
        k = fit_k(rows[:i] + rows[i + 1:])
        loo.append(abs(eaten_pred(row[2], row[3], k) - eaten_true(row[4], row[5])))
    print(f'rows: {n}')
    print(f'MAE naive area ratio (k=1.0):        {mae(rows, 1.0):5.1f} pp')
    print(f'MAE default mid (k=1.25):            {mae(rows, 1.25):5.1f} pp')
    print(f'MAE fitted k={kfit:.2f} (in-sample):    {mae(rows, kfit):5.1f} pp')
    print(f'MAE fitted k, leave-one-out:         {100 * sum(loo) / n:5.1f} pp   <- the honest one')
    print(f'Range [k=1.0..1.5] contains truth:   {100 * inside / n:5.1f} % of rows')

if __name__ == '__main__':
    main()
