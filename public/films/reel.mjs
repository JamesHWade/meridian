// Standalone review reel. No game boot, survey, sound engine or save.
import { ages, byAge, byId } from '../breakthroughs.mjs'
import { mountFilm } from '../breakthrough-films.mjs'

const select = document.querySelector('select')
const host = document.getElementById('film')
for (const age of ages) {
  const group = document.createElement('optgroup')
  group.label = age.name
  for (const { id, title } of byAge(age.id)) group.append(new Option(title, id))
  select.append(group)
}
let dispose
function choose(id) {
  dispose?.()
  select.value = id
  dispose = mountFilm(host, id)
}
select.onchange = () => choose(select.value)
choose(byId(location.hash.slice(1))?.id || 'paper')
