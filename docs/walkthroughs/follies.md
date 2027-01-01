# Raising follies on the world map

**Approved and built.** A folly is a large decoration that stands on the world map. It costs several days of gold, pays nothing and is there to be looked at. This walks through [grand decorations for the world map](https://github.com/JamesHWade/meridian/issues/100).

The pictures are from the finished game and show an invented realm.

## The five follies

![The Great Sundial, the Cascade Fountain, the Lantern Tree, the Moon Gate and the Starlight Wheel](follies/five.webp)

| Folly | Price | In the evening | What moves |
| --- | --- | --- | --- |
| The Great Sundial | 2 usual days | The fires or lamps at its corners are lit | It catches the sun |
| The Cascade Fountain | 3 usual days | The lamps around its rim are lit | The spray glints |
| The Lantern Tree | 5 usual days | Fifteen lanterns glow under the blossom | A few petals drift off |
| The Moon Gate | 8 usual days | One lantern lights the ring | The lantern sways by day |
| The Starlight Wheel | 12 usual days | Every gondola is lit | The wheel turns slowly |

A **usual day** is the middle of the player's last seven days that earned gold. Districts already use it to set their prices.

There is one of each in the realm. Each is about one and a half times as wide as a wonder, with an outline nothing else on the map has.

## 1. First visit

Follies appear once the player's first wonder stands. They're on the **Build wonders** page, below the wonders, and one notice says so.

![Follies on the Build wonders page, each with its price](follies/page.webp)

Every folly shows its picture and price from the start, including the ones the player can't afford.

## 2. Choose a spot

Press a folly and the map opens, the same way it does for a wonder. The folly stands there as it will look, and flags mark the other open spots.

![The Lantern Tree at Whale Cove, before paying](follies/choose.webp)

The left and right arrows try each spot, and the region arrows try another region. Enter pays, and Escape leaves without spending anything.

The folly rises as soon as it's paid for. No tasks are needed. A notice offers **Undo**, and the Chronicle records the day and the cost.

## 3. Save for one you can't afford

If the player can't pay the whole price yet, the button says **Lay the footing** and costs one usual day, which counts toward the price. A real islet appears at that spot, with a tall flag and a small label above it showing the gold still to go.

![A footing at Arch Bay, with a label showing what is still to pay for the Starlight Wheel](follies/saving.webp)

- **The price is set** when the footing is laid, so earning more later never raises it. Until then it follows the player's usual day.
- **The top bar shows what's left too,** whenever no wonder is being built.
- **The gold stays the player's to spend.** Nothing is put aside after the footing.
- **When there's enough,** the label and the top bar turn gold and one notice says so. The player pays the rest and the folly rises.

Only one footing can be laid at a time. The player can give it up, which returns the gold and removes the islet, or move it to another spot for free.

## 4. A quiet day, and coming back later

Nothing decays and nothing is due. After a week away, the islet is still there at the same price, and finished follies stand as they were.

## 5. Move it or put it away

Press a folly on the map to see its name and the day it was raised, with **Move** and **Put away**. Both are free.

Moving works like choosing a spot. In another region the folly takes that region's style, and the player sees it before deciding.

![The Moon Gate on a green islet, a floating rock and a sea stack](follies/regions.webp)

A folly that's put away waits on the **Build wonders** page with a **Place it** button.

## 6. When cities change

Each region has three spots, and they belong to the map. Moving, replacing or removing a city changes nothing, and neither does building a wonder. With nine spots and five follies, there's always room.

| Region | Spots | What a folly stands on |
| --- | --- | --- |
| The Crownlands | Whale Cove, Falls Strait, Arch Bay | A green islet |
| The Skyreach | The Gap, Veil Pool, Cedar Steps | A floating rock |
| The Azure Coast | Middle Water, Crescent Bay, Stack Water | A sea stack |

Nearly all the open land is taken by cities, districts and the five places a wonder can stand in each region. Open water and sky aren't, which is why every folly brings its own ground.

![The Crownlands by day and in the evening, with three follies](follies/map.webp)

On a phone, the map moves to each spot in turn.

![Choosing a spot on a phone](follies/phone.webp)

## What a folly costs in the replay

| | Usual day | Sundial | Fountain | Tree | Gate | Wheel | All five |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Quiet player | 175 | 350 | 525 | 875 | 1,400 | 2,100 | 5,250 |
| Busy player | 1,110 | 2,225 | 3,335 | 5,560 | 8,895 | 13,345 | 33,360 |

If each player kept half of what they earn, and bought the follies in order:

| | Sundial | Fountain | Tree | Gate | Wheel |
| --- | ---: | ---: | ---: | ---: | ---: |
| Quiet player | day 4 | day 10 | day 20 | day 35 | day 58 |
| Busy player | day 6 | day 13 | day 26 | day 46 | day 76 |

This holds each player's average day in the replay steady. The busy player waits longer because their income was still rising, so their usual day is higher than their average.

## Choices that are costly to change later

- **What the save holds:** for each folly, the spot it stands on or that it's put away, and the day it was raised. For the footing, its folly, spot and set price.
- **One of each.** Allowing copies later is easy. Taking them away isn't.
- **Three spots in each region,** each named and checked. Adding one later is easy, but moving one would move a player's folly.
- **The ground is part of each painting.** Changing it means repainting all fifteen.

## Where this differs from the issue

- **The footing is new.** The issue doesn't say what happens when a player can't afford a piece. This gives them something to buy on the first day, and a reason to come back.
- **Two small painted boats came out of the maps,** because they sat where a folly stands: one at Whale Cove and one at Middle Water.

## What changed while building

- **The label stands above the flag.** Under the islet, the voyage panel hid it on a laptop. In the smallest windows it shows only the amount, so that a city name next to it never hides a digit.
- **The map opens where follies show.** It already chose the height that keeps city names clear of the panels. Between equally clear heights, it now takes the one that hides the least of a folly.
- **The sixth card explains the footing,** and a folly the player can't afford still has **See it on the map**.

## Checks

- Buy one outright, and save for one, by keyboard, at phone width and with reduced motion. Reload after each step.
- Earn more after laying a footing, and confirm the price doesn't move. Give the footing up, and confirm the same gold comes back once.
- Move a folly to each region, put it away and place it again. Undo each step.
- Move, replace and remove cities and build wonders around a folly. Confirm that nothing changes.
- Confirm that each folly at each of the nine spots stays clear of every name, badge and wonder, and all five wonder grounds, at every screen size.
- Load a save from before follies.
- Compare daily pay, tribute, levels and ages before and after. None may change.
- Look at all fifteen paintings and three footings by day, at dusk and in each season.
