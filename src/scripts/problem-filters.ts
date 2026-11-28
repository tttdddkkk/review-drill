// 問題一覧の絞り込み。選んだ条件は URL のクエリ（?mode=spec&repo=vuejs/core）に残し、戻ったときも同じ表示にする。
// 絞り込み欄は hidden で出力してあり、JS が動いたときだけ表示する（ないときは全件をそのまま見せる）。
const form = document.querySelector<HTMLFormElement>('#problem-filters');
if (form) {
  const rows = [...document.querySelectorAll<HTMLTableRowElement>('.problem-table tbody tr')];
  const countEl = document.querySelector('#problem-count')!;
  const emptyEl = document.querySelector<HTMLElement>('#problem-empty')!;
  const select = form.querySelector('select')!;

  const params = new URLSearchParams(location.search);
  const mode = params.get('mode') ?? '';
  const repo = params.get('repo') ?? '';
  const radio = form.querySelector<HTMLInputElement>(`input[name="mode"][value="${CSS.escape(mode)}"]`);
  if (radio) radio.checked = true;
  if ([...select.options].some((o) => o.value === repo)) select.value = repo;

  const apply = () => {
    const data = new FormData(form);
    const m = String(data.get('mode') ?? '');
    const r = String(data.get('repo') ?? '');
    let shown = 0;
    for (const row of rows) {
      const ok = (!m || row.dataset.mode === m) && (!r || row.dataset.repo === r);
      row.hidden = !ok;
      if (ok) shown++;
    }
    countEl.textContent = String(shown);
    emptyEl.hidden = shown > 0;

    const q = new URLSearchParams();
    if (m) q.set('mode', m);
    if (r) q.set('repo', r);
    const search = q.toString();
    history.replaceState(null, '', search ? `?${search}` : location.pathname);
  };

  form.addEventListener('change', apply);
  form.addEventListener('submit', (e) => e.preventDefault());
  form.hidden = false;
  apply();
}
