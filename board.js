// The small board at the top: the same keys as in the app, or click and tap.
(() => {
  const board = document.getElementById('board'), cols = document.getElementById('cols')
  let columns = [
    ['To do', '#8b95a1', [['Fix duplicate push notifications', 1, 'High', '10-05'], ['App Store screenshots', 2, 'Low', '10-09'], ['Tests for budget logic', 3, 'Medium']]],
    ['In progress', '#e5ac55', [['Home screen widget', 4, 'Medium', '10-20'], ['Review database access rules', 5]]],
    ['Done', '#62b57c', [['Onboarding flow', 6], ['Expense categories', 7]]],
  ]
  let sel = [1, 0]
  const clamp = (n, max) => Math.max(0, Math.min(n, max))

  const draw = (focus) => {
    cols.innerHTML = columns.map(([name, colour, tasks], c) => `<div class="col ${c === 2 ? 'done' : ''}"><h3><i style="background:${colour}"></i>${name}<span>${tasks.length}</span></h3>${
      tasks.map(([title, id, priority, due], i) => {
        const on = sel[0] === c && sel[1] === i
        return `<button type="button" class="card ${on ? 'sel' : ''}" tabindex="${on ? 0 : -1}" aria-pressed="${on}" data-at="${c},${i}">${title}<small>#${id}${priority ? ` <span class="${priority.toLowerCase()}">${priority}</span>` : ''}${due ? ` <span>${due}</span>` : ''}</small></button>`
      }).join('')}</div>`).join('')
    const card = cols.querySelector('.sel')
    if (!card) return
    if (focus) card.focus({ preventScroll: true })
    if (cols.scrollWidth > cols.clientWidth) cols.scrollLeft = card.parentElement.offsetLeft - cols.offsetLeft - 12
  }

  // Moving past an empty column keeps going, so a card is always selected.
  const go = (step) => {
    for (let c = sel[0] + step; c >= 0 && c <= 2; c += step) {
      if (columns[c][2].length) { sel = [c, clamp(sel[1], columns[c][2].length - 1)]; return }
    }
  }
  const move = (step) => {
    const [from, i] = sel, to = clamp(from + step, 2)
    if (to === from) return
    const task = columns[from][2][i]
    columns = columns.map(([n, colour, tasks], c) => [n, colour, c === from ? tasks.filter((t) => t !== task) : c === to ? [task, ...tasks] : tasks])
    sel = [to, 0]
  }
  const row = (step) => { sel = [sel[0], clamp(sel[1] + step, columns[sel[0]][2].length - 1)] }
  const keys = { h: () => go(-1), l: () => go(1), j: () => row(1), k: () => row(-1), H: () => move(-1), L: () => move(1),
    ArrowLeft: () => go(-1), ArrowRight: () => go(1), ArrowDown: () => row(1), ArrowUp: () => row(-1) }

  cols.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !keys[e.key]) return
    e.preventDefault(); keys[e.key](); draw(true)
  })
  cols.addEventListener('click', (e) => {
    const card = e.target.closest('.card')
    if (card) { sel = card.dataset.at.split(',').map(Number); draw(true) }
  })
  board.querySelectorAll('[data-move]').forEach((b) => b.addEventListener('click', () => { move(Number(b.dataset.move)); draw(false) }))
  draw(false)
})()
