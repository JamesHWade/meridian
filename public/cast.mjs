// The council: who they are and how they look when they talk. Every word they
// say lives in dialogue.mjs.

import { button, esc } from './dom.mjs'
import { icon as i } from './icons.mjs'

export const cast = {
  tolliver: {
    name: 'Tolliver',
    role: 'Mapmaker',
    art: 'guide',
    about: 'I draw the maps. When one is wrong, I call it a prediction.',
    where: 'On your turn panel and aboard the ship. Select him to ask what he would do next.',
  },
  maud: {
    name: 'Maud',
    role: 'Lamplighter',
    art: 'warden',
    about: 'I keep a lamp lit for every city. Come home when you can, dear.',
    where: 'With the cities that have gone quiet.',
  },
  dabney: {
    name: 'Dabney',
    role: 'Harbormaster',
    art: 'harbormaster',
    about: 'If it floats, I have a form for it. If it sinks, I have a different form.',
    where: 'On the quay, with your errands and the morning dispatch.',
  },
  ashlar: {
    name: 'Ashlar',
    role: 'Master builder',
    art: 'architect',
    about: 'You finish things. I build things. It will stand.',
    where: 'At her drawing table, wherever something is going up.',
  },
  wren: {
    name: 'Wren',
    role: 'Courier',
    art: 'courier',
    about: 'Yes, Wren. Yes, I am a falcon. It’s a family name.',
    where: 'On the roads between projects, and back with whatever your agents send.',
  },
  hartley: {
    name: 'Hartley',
    role: 'Chronicler',
    art: 'chronicler',
    about: 'I write it all down. I improve it slightly.',
    where: 'With the Chronicle, and beside you when a day is written up.',
  },
}

// Decrees name a painting. The fox has one of his own for the wager.
export const whoIs = (art) =>
  art === 'fox-wager' ? 'tolliver' : Object.keys(cast).find((id) => cast[id].art === art)

export const face = (id, cls = 'castFace') =>
  `<img class="${cls}" src="art/${cast[id].art}.webp" alt="" draggable="false">`

export const byline = (id) => `<span class="byline"><b>${cast[id].name}</b> ${cast[id].role}</span>`

// Someone with a page of their own opens it. Their portrait can be prodded.
export const advisorBar = (id, said, extra = '') =>
  `<div class="advisorBar">${button('poke', face(id), 'castPoke', id, 'Talk to ' + cast[id].name)}
    <div>${byline(id)}<p class="said" aria-live="polite">${esc(said)}</p>${extra}</div></div>`

// A remark inside a page or a notice.
export const aside = (id, line) =>
  `<div class="castAside">${face(id)}<p><b>${cast[id].name}</b> ${esc(line)}</p></div>`

// What the fox is saying, above the panel he sits on. The empty box stays in the
// page so that a screen reader hears the words arrive.
export const bubble = (says) =>
  `<div data-key="fox-says" class="foxSays" role="status">${
    says
      ? `<p>${esc(says.text)}</p>${button('hush', i('cross', 14), 'bare', '', 'Thanks, Tolliver')}${says.act ? button(says.act, esc(says.label) + i('right', 14), 'do', says.id) : ''}`
      : ''
  }</div>`

// Two of them at the council table. The first to speak stands on the left, and
// both of them face the middle.
export function hall(lines) {
  const [left] = lines[0]
  const right = lines.find(([who]) => who !== left)?.[0]
  let delay = 0.45
  return `<div class="storyBanner hall">
    <img class="view" src="art/council-hall.webp" alt="" draggable="false">
    ${face(left, 'player')}${right ? face(right, 'player far') : ''}
    <ol class="exchange" role="list">${lines
      .map(([who, text], n) => {
        const at = delay.toFixed(2)
        delay += 0.55 + Math.min(1.65, text.length / 42)
        return `<li class="${who === left ? '' : 'far'}" style="--n:${n};--delay:${at}s"><b>${cast[who].name}</b> ${esc(text)}</li>`
      })
      .join('')}</ol></div>`
}

export const gallery = () =>
  `<div class="castGallery">${Object.keys(cast)
    .map((id) => advisorBar(id, cast[id].about, `<small>${cast[id].where}</small>`))
    .join('')}</div>`
