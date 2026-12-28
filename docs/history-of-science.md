# History of science breakthroughs

Meridian's history-of-science catalog pairs real industrial and scientific breakthroughs with small choices in play, aligned with the [roadmap](roadmap.md) and GitHub issues [#76](https://github.com/JamesHWade/meridian/issues/76), [#96](https://github.com/JamesHWade/meridian/issues/96), [#97](https://github.com/JamesHWade/meridian/issues/97), [#98](https://github.com/JamesHWade/meridian/issues/98), [#99](https://github.com/JamesHWade/meridian/issues/99), [#107](https://github.com/JamesHWade/meridian/issues/107), and [#108](https://github.com/JamesHWade/meridian/issues/108). This guide renders every age, story, picture, next-morning question, source, and music cue from `public/breakthroughs.json` so a person can check the facts and approve each piece before gameplay wires it in.

## What is in this catalog

- **Six ages, thirty-six breakthroughs** (`public/breakthroughs.json` and `public/breakthroughs.mjs`). Each entry includes a one-sentence hook, a concrete science nugget, a one-minute story (~185–250 words) covering global origins as well as harms and overlooked contributors, a next-morning check question, a daily-agent-free **Spark**, and two or more verified sources (at least one free to read).
- **Planned vs. proposed unlocks**: 8 unlocks come directly from issues `#97`, `#107`, and `#108` (`status: "planned"`): the Golden Age starter six (`paper` through `blast-furnace`), `argand-lamp` (`shared_light`), and `submarine-telegraph` (`shared_cargo`). The other 28 unlocks are marked `status: "proposed"` for maintainer review before `#96` ships.
- **Original artwork** (`public/art/breakthroughs/`): 36 full-bleed `1024 × 576` WebP plates painted with Nano Banana 3 using `council-hall.webp` and `isle-0.webp` as style references. Every painting depicts tools, apparatus, and places rather than portraits of real people. Exact prompts are recorded in [ART.md](../ART.md#history-of-science-breakthroughs).
- **Original music** (`public/audio/breakthroughs/`): six seamless `-18 LUFS` era loops (`founding.mp3` through `legends.mp3`) plus a `-15 LUFS` unveiling cue (`breakthrough-fanfare.mp3`), generated with OpenAI Sound via Codex and mastered with `master_music.py`. Exact prompts and measured levels live in [MUSIC.md](../MUSIC.md#history-of-science).
- **Private story packs (`#99`)**: `validateStoryPack()` in `public/breakthroughs.mjs` validates the JSON-only story-pack format so a group can load local stories without running executable code, inventing arbitrary unlocks, or linking unsafe URLs.

## Ages at a glance

| Age | Name | Span | Era music | Breakthroughs |
| --- | --- | --- | --- | --- |
| 1 | [Age of Founding](#age-1-founding) | Ancient world | [`founding.mp3`](../public/audio/breakthroughs/founding.mp3) | Salt & Deep Brine, Bronze Smelting, Ancient Glass, Iron & Crucible Steel, Pozzolana & Roman Concrete, Plant-Ash Alkali & Soap |
| 2 | [Golden Age](#age-2-golden) | About 750 to 1700 | [`golden.mp3`](../public/audio/breakthroughs/golden.mp3) | Paper, Printing, Mechanical Clock, Distillation, Glass Lenses, Blast Furnace |
| 3 | [Age of Lanterns](#age-3-lanterns) | About 1770 to 1830 | [`lanterns.mp3`](../public/audio/breakthroughs/lanterns.mp3) | The Argand Lamp, Oxygen & Combustion, Soda from Salt, The Separate Condenser, Chlorine Bleaching, The Voltaic Pile & Electrochemistry |
| 4 | [Age of Sails](#age-4-sails) | About 1830 to 1860 | [`sails.mp3`](../public/audio/breakthroughs/sails.mp3) | Submarine Cables & Gutta-Percha, Sulfuric Acid by the Contact Process, Vulcanized Rubber, Mauve & Coal-Tar Dyes, The Bessemer Converter, Superphosphate Fertilizer |
| 5 | [Age of Stars](#age-5-stars) | About 1860 to 1945 | [`stars.mp3`](../public/audio/breakthroughs/stars.mp3) | The Periodic Table, Bromine from Brine, Ammonia from Air, Aluminum by Electrolysis, The Solvay Process, Deep-Tank Penicillin |
| 6 | [Age of Legends](#age-6-legends) | 1945 to today | [`legends.mp3`](../public/audio/breakthroughs/legends.mp3) | Modern Catalysts, Computing & Silicon Fabrication, Green Chemistry & Closed-Loop Recycling, Reverse Osmosis Desalination, Lithium-Ion Batteries, Silicon Photovoltaics |

Unveiling fanfare: [`breakthrough-fanfare.mp3`](../public/audio/breakthroughs/breakthrough-fanfare.mp3).

---

<a id="age-1-founding"></a>
## Age 1 · Age of Founding (Ancient world)

Before chemistry had a name, miners, potters, smelters, and soapmakers built the first high-temperature and extractive industries out of salt, clay, volcanic ash, and ore.

Era theme: [`public/audio/breakthroughs/founding.mp3`](../public/audio/breakthroughs/founding.mp3)

| # | Breakthrough | Era | Unlock (`status`) | Spark |
| --- | --- | --- | --- | --- |
| 1 | [Salt & Deep Brine](#salt) | c. 200 BCE – 1835 | Salt the Stores (`preserve_plan`, proposed) | Bring back a quiet city |
| 2 | [Bronze Smelting](#bronze) | c. 3300 – 1050 BCE | Cast Trade Weights (`alloy_tribute`, proposed) | Finish a task that unblocks work in another project |
| 3 | [Ancient Glass](#glass) | c. 2500 BCE – 300 CE | Clear Glass Panes (`prism_preview`, proposed) | Visit three town squares |
| 4 | [Iron & Crucible Steel](#iron) | c. 1400 BCE – 600 CE | Tempered Tools (`forged_bounty`, proposed) | Clear two repository upkeep errands |
| 5 | [Pozzolana & Roman Concrete](#concrete) | c. 200 BCE – 125 CE | Marine Concrete (`harbor_seawall`, proposed) | Give a verdict on a project roadmap |
| 6 | [Plant-Ash Alkali & Soap](#alkali-soap) | c. 2800 BCE – 1200 CE | Scoured Quays (`clean_quays`, proposed) | Sweep repo detritus or clear a forgotten stash |

<a id="salt"></a>
### Salt & Deep Brine

![Salt & Deep Brine](../public/art/breakthroughs/salt.webp)

**Era:** c. 200 BCE – 1835 · **Places:** Zigong (Sichuan) · Hallstatt · Wieliczka · **Length:** 203 words (~0.9 min)

**Unlock (proposed):** Salt the Stores (`preserve_plan`) — Carry one unused decree perk into the next turn once per week.  
**Spark:** Bring back a quiet city (`return_quiet`)

> **Hook:** Sichuan drillers bored half a mile through solid rock with bamboo cables and piped underground natural gas to boil their brine dry.
>
> **Nugget:** A thousand years before Western oil rigs, salt drillers in Zigong sank narrow boreholes with iron bits on flexible bamboo strips and burned methane piped through tung-oil-sealed bamboo lines to evaporate brine.

People needed salt to keep meat, fish, and vegetables edible across winter, and inland states without coastlines had to pull it from stone. Around the Han dynasty in Sichuan, China, salt makers stopped digging wide pits and began pounding narrow boreholes straight down into subterranean brine beds. By the eleventh century in Zigong, crews dropped heavy iron fishtail bits hung from supple split-bamboo cables and lined the shafts with hollow bamboo casing. In 1835, workers at the Shenghai Well reached 1,001 meters using only human muscle, oxen, and wooden derricks—the deepest borehole on Earth at the time.

Boiling brine dry consumed hills of firewood until drillers tapped trapped pockets of underground natural gas alongside the salt water. They routed that gas kilometers through bamboo pipelines caulked with tung oil and hemp to fire rows of iron evaporating pans, creating an integrated mineral and fuel utility centuries before modern petroleum engineering.

Salt’s necessity made it an instrument of power. Han emperors nationalized the trade to finance frontier armies, France’s hated gabelle tax drove peasants to prison or the galleys for smuggling untaxed brine, and underground mines from Hallstatt to Wieliczka relied on prisoners and bound laborers who worked in choking damp and collapsing galleries.

**Harms and people left out:** State salt monopolies taxed the poor heavily (as under France's gabelle), early boiling stripped forests bare, and deep salt mines relied heavily on forced and convict labor in hazardous shafts.

<details>
<summary><strong>Next-morning check:</strong> How did salt workers in Zigong eventually replace scarce firewood under their brine-evaporating pans?</summary>

- **A.** They burned underground natural gas carried through sealed bamboo pipelines. *(correct)*
- **B.** They focused sunlight onto the pans with polished bronze mirrors.
- **C.** They imported coal down the Yangtze from coastal ports.
- **D.** They froze the brine in winter pits to skim off pure crystals.

Drillers hit subterranean methane pockets while boring for brine and piped the gas through tung-oil-sealed bamboo lines straight to the boiling pans.
</details>

**Sources**

- [Salt — History and Production](https://www.britannica.com/science/salt) (Encyclopædia Britannica, free) — Overview of ancient salt mining, evaporation, and state monopolies including the gabelle.
- [The Merchants of Zigong: Industrial Entrepreneurship in Early Modern China (Madeleine Zelin, 2005)](https://cup.columbia.edu/book/the-merchants-of-zigong/9780231135979/) (Columbia University Press, paywalled/abstract) — Definitive archival history of Sichuan's bamboo percussion drilling, natural-gas piping, and the 1835 Shenghai Well.
- [Ancient Chinese Drilling](https://cseg.ca/ancient-chinese-drilling/) (Canadian Society of Exploration Geophysicists (CSEG), free) — Technical history of Han-to-Qing percussion bits, bamboo casing, and the 1,001-meter Shenghai Well.

---

<a id="bronze"></a>
### Bronze Smelting

![Bronze Smelting](../public/art/breakthroughs/bronze.webp)

**Era:** c. 3300 – 1050 BCE · **Places:** Mesopotamia · Aegean · Anyang (Shang China) · **Length:** 209 words (~0.9 min)

**Unlock (proposed):** Cast Trade Weights (`alloy_tribute`) — Lit cities linked by a project route each send +2 extra tribute when both are lit.  
**Spark:** Finish a task that unblocks work in another project (`unblock_cross`)

> **Hook:** The first bronze smiths hardened copper with arsenic before tin took over—and paid for it in nerve damage and chronic poisoning.
>
> **Nugget:** Shang foundries at Anyang cast 800-kilogram ritual vessels in disposable multi-part clay molds, turning the casting seams themselves into crisp raised ornament.

Pure copper is soft enough to bend in the hand, so early smelters across Southwest Asia and the Balkans began melting copper ores mixed with arsenic-bearing minerals around 3300 BCE. Adding just a few percent arsenic lowered the melting point and produced a hard, silvery alloy. Tin proved far better once long-distance caravan routes linked copper mines in Cyprus and Oman with tin deposits in Central Asia, Cornwall, and East Asia: roughly nine parts copper to one part tin poured cleanly and held a lasting edge.

Nowhere reached greater industrial scale than Shang dynasty China around 1600 to 1046 BCE. While Mediterranean artisans mostly used lost-wax casting, foundries at Anyang perfected piece-mold casting. Workers sculpted a clay model, packed wet clay around it, sliced the outer shell into interlocking sections, fired the pieces, and reassembled them around a shaved core. Every finished tripod or wine vessel required breaking its mold, and teams of miners, charcoal burners, potters, and founders coordinated pours of hundreds of kilograms of molten metal.

Those vessels carried a hidden price. Roasting arsenical ores released toxic arsenic trioxide fumes that crippled smiths with nerve damage and skin lesions, and Shang ritual bronzes contained up to twenty percent lead, filling poorly ventilated pit foundries with lead vapor.

**Harms and people left out:** Smelting arsenical copper released deadly arsenic trioxide fumes, while high-lead Shang casting exposed anonymous foundry workers to chronic lead poisoning in smoke-filled pits.

<details>
<summary><strong>Next-morning check:</strong> Why was every Shang dynasty bronze vessel cast at Anyang structurally one of a kind?</summary>

- **A.** The fitted outer clay piece-molds had to be broken apart to release the cooled bronze. *(correct)*
- **B.** Tin supplies ran out after each single pour.
- **C.** Royal law forbade making two vessels from the same alloy.
- **D.** Lost-wax models melted unevenly in river-clay ovens.

Shang artisans used disposable clay section-molds that were fractured to remove the finished casting, so each pour required a freshly carved mold.
</details>

**Sources**

- [Shang and Zhou Dynasties: The Bronze Age of China](https://www.metmuseum.org/essays/shang-and-zhou-dynasties-the-bronze-age-of-china) (The Metropolitan Museum of Art, free) — Curatorial essay on Shang piece-mold casting, foundry organization, and Anyang ritual bronzes.
- [Bronze Age](https://www.britannica.com/event/Bronze-Age) (Encyclopædia Britannica, free) — Chronology of arsenical copper, tin-bronze trade networks, and early metallurgy.

---

<a id="glass"></a>
### Ancient Glass

![Ancient Glass](../public/art/breakthroughs/glass.webp)

**Era:** c. 2500 BCE – 300 CE · **Places:** Mesopotamia · Amarna · Levantine Coast · Rome · **Length:** 201 words (~0.9 min)

**Unlock (proposed):** Clear Glass Panes (`prism_preview`) — Preview a city's next milestone skyline inside its panel before reaching it.  
**Spark:** Visit three town squares (`visit_towns`)

> **Hook:** Glass was prized alongside gold and lapis lazuli for fifteen centuries until Levantine artisans invented the hollow iron blowpipe and turned it into everyday tableware.
>
> **Nugget:** Roman glassmaking split into two industries: massive coastal tank furnaces in Egypt and the Levant melted raw silica and natron into multi-ton slabs, which ships carried to local glassblowers across the empire.

Silica sand melts only above 1,700 °C—far hotter than an ancient hearth—so early glassmakers in Mesopotamia around 2500 BCE learned to add an alkali flux from burned desert plants or Egyptian lake salts called natron. That lowered the melt to around 1,100 °C, and lime in coastal shells stabilized the cooled glass against water. By 1500 BCE, royal workshops at Amarna in Egypt trailed threads of cobalt-blue and turquoise glass around clay cores on metal rods, producing vessels traded on par with precious stones.

Everything changed along the Syro-Palestinian coast in the first century BCE with the invention of glassblowing. Gathering a gob of molten glass on a hollow iron tube and inflating it cut shaping time from hours to minutes. Roman workshops scaled the craft into an empire-wide supply chain: primary tank furnaces near Egypt's Wadi Natrun and the Levantine sands fused raw batches weighing several tons at a time, then broke the cooled slabs into chunks shipped across the Mediterranean to secondary city workshops.

Cheap flasks and bathhouse windowpanes relied on heavy ecological and human spending. Sustained high-temperature firing stripped coastal timberlands across the eastern Mediterranean, and enslaved furnace stokers endured blistering radiant heat, burns, and lung-damaging silica dust.

**Harms and people left out:** Primary glass tank furnaces consumed vast coastal forests for fuel, while enslaved and low-status stokers worked amid extreme radiant heat, burns, and fine silica dust.

<details>
<summary><strong>Next-morning check:</strong> What chemical role did Egyptian natron or plant ash play in ancient glassmaking?</summary>

- **A.** It acted as a flux that lowered the melting temperature of silica sand to what ancient furnaces could reach. *(correct)*
- **B.** It colored clear glass deep cobalt blue.
- **C.** It coated the inside of clay cores so molten glass would not stick.
- **D.** It strengthened finished glass panes against shattering.

Pure silica melts above 1,700 °C; adding sodium-rich natron or plant ash lowered the melting point into the ~1,100 °C range achievable by ancient kilns.
</details>

**Sources**

- [Roman Glass](https://www.metmuseum.org/essays/roman-glass) (The Metropolitan Museum of Art, free) — History of Syro-Palestinian glassblowing, Roman primary natron glass, and trade.
- [History of Glassmaking](https://www.britannica.com/technology/glass/History-of-glassmaking) (Encyclopædia Britannica, free) — Coverage of Mesopotamian beads, Egyptian core-forming at Amarna, and Roman tank furnaces.

---

<a id="iron"></a>
### Iron & Crucible Steel

![Iron & Crucible Steel](../public/art/breakthroughs/iron.webp)

**Era:** c. 1400 BCE – 600 CE · **Places:** Anatolia · Nok (West Africa) · Southern India · **Length:** 199 words (~0.9 min)

**Unlock (proposed):** Tempered Tools (`forged_bounty`) — Upkeep errands that have waited a week pay +5 extra gold when proven cleared.  
**Spark:** Clear two repository upkeep errands (`clear_errands`)

> **Hook:** Iron smelting emerged independently in sub-Saharan Africa without a Bronze Age, while South Indian smiths were already sealing iron and plant matter in clay crucibles to make liquid steel.
>
> **Nugget:** Wootz crucible steel made in southern India from around 300 BCE traveled across the Indian Ocean as round ingots that Damascus bladesmiths forged into wavy, razor-edged steel.

Iron ore lies underfoot almost everywhere, unlike scarce tin, yet unlocking it demanded tighter temperature control than bronze. Early bloomery furnaces in Bronze Age Anatolia—used systematically by the Hittites between 1400 and 1200 BCE—never melted iron completely. Instead, charcoal stripped oxygen from ore around 1,200 °C, leaving a spongy mass called a bloom that smiths hammered repeatedly to squeeze out glassy slag.

Sub-Saharan Africa wrote its own metallurgical chapter without passing through a Bronze Age first. Radiocarbon dates from furnace sites of the Nok culture in central Nigeria, such as Taruga, show skilled iron smelting underway by the mid-first millennium BCE. Meanwhile, in southern India and Sri Lanka by roughly 300 BCE, artisans mastered true crucible steel known as Wootz. They packed wrought iron, wood chips, and specific leaves into sealed clay crucibles and fired them for days until the iron absorbed roughly 1.5 percent carbon and liquified completely. Cooled slowly into small cakes and exported to Persia and Syria, Wootz ingots became the famed watered blades of Damascus.

Cheap iron plows expanded harvests across three continents, yet charcoal hunger stripped woodlands around smelting centers and armed armies with mass-produced spears and swords at far lower cost than bronze.

**Harms and people left out:** Intensive charcoal burning stripped forests around ancient smelting districts, while abundant iron lowered the cost of arming large infantry armies for conquest.

<details>
<summary><strong>Next-morning check:</strong> How did South Indian Wootz makers produce high-carbon crucible steel?</summary>

- **A.** They sealed iron with carbon-rich wood and plant leaves inside clay crucibles and heated them until the metal melted. *(correct)*
- **B.** They hammered meteoric iron cold on basalt anvils without a furnace.
- **C.** They mixed molten bronze with ground volcanic rock.
- **D.** They cooled red-hot iron blooms directly in seawater trenches.

Sealing iron with organic carbon sources inside clay crucibles let the metal absorb controlled carbon and fuse into homogeneous liquid steel.
</details>

**Sources**

- [The Age of Iron in West Africa](https://www.metmuseum.org/essays/the-age-of-iron-in-west-africa) (The Metropolitan Museum of Art, free) — Archaeological overview of independent West African iron smelting, including Nok furnaces.
- [The Origins of Iron Metallurgy in Africa: New Light on its Antiquity (Hamady Bocoum, ed.)](https://unesdoc.unesco.org/ark:/48223/pf0000136270) (UNESCO Publishing, free) — UNESCO scholarly monograph documenting early African smelting traditions.
- [Wootz Steel](https://www.britannica.com/technology/wootz-steel) (Encyclopædia Britannica, free) — History and metallurgy of South Indian crucible steel and Damascus blades.

---

<a id="concrete"></a>
### Pozzolana & Roman Concrete

![Pozzolana & Roman Concrete](../public/art/breakthroughs/concrete.webp)

**Era:** c. 200 BCE – 125 CE · **Places:** Pozzuoli · Caesarea Maritima · Rome · **Length:** 202 words (~0.9 min)

**Unlock (proposed):** Marine Concrete (`harbor_seawall`) — A city with a compelling roadmap stays lit five extra days before fading.  
**Spark:** Give a verdict on a project roadmap (`roadmap_verdict`)

> **Hook:** Modern steel-reinforced seawalls crumble in decades, while Roman harbor piers made with volcanic ash and hot-mixed quicklime still harden in Mediterranean surf after two thousand years.
>
> **Nugget:** Those white millimeter flecks long dismissed as sloppy mixing in Roman concrete turned out to be reactive quicklime reserves that dissolve when water enters a crack and seal it shut.

Ordinary lime mortar dissolves underwater and cures only where air can reach it. By the second century BCE, builders around the Bay of Naples discovered that mixing burnt lime with powdery volcanic ash quarried near Pozzuoli—called pozzolana—created hydraulic mortar that hardened straight inside seawater. Packed around stone rubble, this opus caementicium let Roman engineers pour the harbor breakwaters at Caesarea Maritima, miles of aqueducts, and the 43-meter unreinforced dome of the Pantheon, still standing nearly two millennia later.

For decades, scientists wondered why tiny white chunks called lime clasts peppered Roman masonry, blaming careless labor. In 2023, researchers led by Linda Seymour and Admir Masic at MIT analyzed samples from Privernum and found the clasts came from deliberate hot mixing: combining dry quicklime directly with pozzolana and water. The exothermic reaction left brittle calcium pockets throughout the wall. When a hairline crack forms and rainwater or seawater seeps in, the clast dissolves and recrystallizes as calcite or reacts with volcanic ash, healing the crack before it widens.

Roman monumental engineering rested on coerced hands. Quarrymen, lime-kiln burners, and port haulers were overwhelmingly enslaved workers and convicts who suffered caustic lime burns, lung disease from kiln smoke, and high mortality in stone pits.

**Harms and people left out:** Lime kilns and volcanic ash quarries relied heavily on enslaved people and condemned prisoners exposed to caustic quicklime burns, choking kiln smoke, and quarry collapses.

<details>
<summary><strong>Next-morning check:</strong> According to the 2023 MIT study, what did the tiny white lime clasts inside Roman concrete actually do?</summary>

- **A.** They acted as reactive calcium reserves that dissolved in water to seal hairline cracks. *(correct)*
- **B.** They trapped air bubbles to keep harbor piers floating.
- **C.** They prevented volcanic ash from heating up during mixing.
- **D.** They marked which guild supplied each batch of mortar.

Hot-mixing with quicklime created reactive lime clasts; when cracks let water in, dissolved calcium recrystallized and healed the fracture.
</details>

**Sources**

- [Hot mixing: Mechanistic insights into the durability of ancient Roman concrete](https://www.science.org/doi/10.1126/sciadv.add1602) (Science Advances (Seymour, Masic et al., 2023), free) — Open-access primary study demonstrating hot mixing and self-healing lime clasts.
- [Riddle solved: Why was Roman concrete so durable?](https://news.mit.edu/2023/roman-concrete-durability-lime-casts-0106) (MIT News, free) — Accessible overview of pozzolana chemistry, hot mixing, and modern concrete implications.

---

<a id="alkali-soap"></a>
### Plant-Ash Alkali & Soap

![Plant-Ash Alkali & Soap](../public/art/breakthroughs/alkali-soap.webp)

**Era:** c. 2800 BCE – 1200 CE · **Places:** Mesopotamia · Aleppo · Nablus · **Length:** 200 words (~0.9 min)

**Unlock (proposed):** Scoured Quays (`clean_quays`) — Clearing repo detritus or old stashes keeps a city lit for two extra days.  
**Spark:** Sweep repo detritus or clear a forgotten stash (`clear_detritus`)

> **Hook:** The word alkali comes straight from the Arabic al-qali—the burned ashes of desert saltwort that Levantine soapmakers boiled with olive oil to invent hard bar soap.
>
> **Nugget:** Long before modern factories, soap boilers in Aleppo and Nablus stacked freshly cut olive-oil blocks into tall vented towers that cured in dry air for up to a year—and inspired Castile and Marseille soaps across Europe.

Water alone cannot lift grease from wool or skin. Around 2800 BCE in Mesopotamia, scribes recorded recipes for boiling animal fats and vegetable oils with wood ashes—saponification, one of humanity’s oldest deliberate chemical syntheses. Those early pastes scoured raw wool for textile fullers and treated skin sores rather than bathing daily.

Hard, transportable bar soap came of age in the Levant during the Islamic Golden Age, centered in Aleppo and Nablus. Rather than soft potassium-rich wood ash, soapmakers leached soda-rich ashes from burned halophyte desert plants called al-qali or qilw—the root of our word alkali. Boiled for days in sunken stone-and-copper vats with abundant local olive oil (and fragrant laurel berry oil in Aleppo), the mixture reacted into firm sodium soap. Workers poured the hot paste across stone floors, scored and stamped each square by hand, and built airy cylindrical towers where bars cured for six to twelve months. Medieval geographers noted Nablusi soap shipping across the Mediterranean, inspiring Castile and Marseille soapmaking guilds.

Soapmaking carried harsh industrial hazards. Caustic lye blinded and burned vat tenders, boiling cauldrons fouled urban water channels, and growing European demand later stripped wild coastal barilla shrubs bare across Spain until synthetic soda ash arrived.

**Harms and people left out:** Caustic plant-ash lye caused severe burns and blindness among vat tenders, waste lye polluted town waterways, and booming European soap demand overharvested Mediterranean saltwort habitats.

<details>
<summary><strong>Next-morning check:</strong> Where does the chemical word 'alkali' come from?</summary>

- **A.** The Arabic al-qali, referring to the burned ashes of soda-rich saltwort plants. *(correct)*
- **B.** The Greek word for olive oil pressed in stone mills.
- **C.** A Roman port in Sicily that traded laundry clay.
- **D.** The Latin name of the copper cauldrons used by soap guilds.

Alkali derives from Arabic al-qali, the calcined ashes of saline-soil plants that supplied sodium carbonate for early hard soap and glass.
</details>

**Sources**

- [Craftsmanship of Aleppo Ghar Soap](https://ich.unesco.org/en/RL/craftsmanship-of-aleppo-ghar-soap-02132) (UNESCO Intangible Cultural Heritage, free) — Official UNESCO documentation of traditional olive-and-laurel vat cooking, floor cutting, and curing towers.
- [Tradition of Nabulsi Soap Making in Palestine](https://ich.unesco.org/en/RL/tradition-of-nabulsi-soap-making-in-palestine-02112) (UNESCO Intangible Cultural Heritage, free) — Documentation of olive-oil and Jordan Valley plant-ash (qilw) hard bar soap production.
- [Soap and Detergent — History](https://www.britannica.com/science/soap) (Encyclopædia Britannica, free) — Historical arc from Mesopotamian fat-and-ash scouring pastes to Mediterranean olive-oil bar soaps.

---

<a id="age-2-golden"></a>
## Age 2 · Golden Age (About 750 to 1700)

The first six breakthroughs—open to every player from the start—trace how papermaking, printing, mechanical clocks, distillation, clear optical glass, and the blast furnace moved across Eurasia and reshaped work.

Era theme: [`public/audio/breakthroughs/golden.mp3`](../public/audio/breakthroughs/golden.mp3)

| # | Breakthrough | Era | Unlock (`status`) | Spark |
| --- | --- | --- | --- | --- |
| 1 | [Paper](#paper) | c. 105 CE – 1300s | Buy a fresh set of decrees (`fresh_decrees`, planned) | Finish a writing task |
| 2 | [Printing](#printing) | 868 – 1455 | Buy a fourth plan slot (`fourth_plan_slot`, planned) | Ship a release |
| 3 | [Mechanical Clock](#mechanical-clock) | 1088 – 1656 | Buy one more build in Morning dispatch (`extra_dispatch_build`, planned) | Close three days |
| 4 | [Distillation](#distillation) | c. 800 – 1300 | Swap one batch you're offered (`swap_batch`, planned) | Correctly find a problem in a batch |
| 5 | [Glass Lenses](#glass-lenses) | c. 1021 – 1670s | See tomorrow's decrees tonight (`preview_tomorrow_decrees`, planned) | Finish a scout or research task |
| 6 | [Blast Furnace](#blast-furnace) | c. 200 BCE – 1709 | Raise two wonders in one region (`two_wonders_region`, planned) | Clear a repair errand |

<a id="paper"></a>
### Paper

![Paper](../public/art/breakthroughs/paper.webp)

**Era:** c. 105 CE – 1300s · **Places:** Luoyang · Samarkand · Baghdad · Fabriano · **Length:** 214 words (~1.0 min)

**Unlock (planned):** Buy a fresh set of decrees (`fresh_decrees`) — Pay gold to draw three new council decrees before proclaiming one.  
**Spark:** Finish a writing task (`writing`)

> **Hook:** Paper turned discarded hemp nets and worn linen rags into a writing surface light enough to travel the Silk Road and cheap enough to remake learning.
>
> **Nugget:** Before Europe printed a single book, Baghdad hosted more than a hundred paper and book shops, and thirteenth-century mills in Fabriano added water-powered stampers, gelatin sizing, and wire watermarks.

Before paper, writing meant choosing between fragile Egyptian papyrus, bulky bamboo slips, or parchment scraped from the skins of entire flocks of sheep. Archaeological fragments show rough plant-fiber sheets in China as early as the second century BCE, and in 105 CE the Han court official Cai Lun reported a standardized process in Luoyang. By beating mulberry inner bark, hemp waste, old cloth rags, and worn fishing nets into water, then lifting the matted fibers on a fine woven screen, papermakers produced thin, flexible sheets at a fraction of silk’s cost.

The craft traveled east to Korea and Japan and west along Central Asian trade routes, accelerating after Chinese artisans reached Samarkand in the eighth century. Where mulberry was scarce, papermakers in Samarkand and Abbasid Baghdad adapted the process to linen and hemp rags; Baghdad’s booksellers’ quarter soon numbered over a hundred shops, fueling translation and scholarship. Moving through Islamic Spain and Sicily into Italy, thirteenth-century mills in Fabriano paired water-powered trip-hammers with animal-gelatin sizing that kept iron-gall ink from bleeding, and wove wire watermarks into their molds around 1282.

Paper’s supply chain had a rough underside. For centuries European mills depended on poor ragpickers sorting soiled linen—often from sickrooms—and retting vats fouled downstream rivers long before nineteenth-century wood-pulp mills began clear-cutting northern forests.

**Harms and people left out:** Rag-paper mills relied on impoverished ragpickers exposed to infectious soiled cloth and discharged foul retting effluent into streams; later wood-pulp paper drove heavy deforestation and chemical river pollution.

<details>
<summary><strong>Next-morning check:</strong> What did thirteenth-century papermakers in Fabriano add so European iron-gall ink would not bleed into the sheet?</summary>

- **A.** Animal-gelatin sizing, alongside water-powered stampers and wire watermarks. *(correct)*
- **B.** Finely ground mulberry bark imported from Luoyang.
- **C.** A coating of olive oil and beeswax pressed under stone rollers.
- **D.** Egyptian natron dissolved directly in the pulp vat.

Fabriano mills replaced mold-prone starch coatings with animal-gelatin sizing, sealing rag paper cleanly against iron-gall ink.
</details>

**Sources**

- [Papermaking — Historical Development](https://www.britannica.com/technology/papermaking) (Encyclopædia Britannica, free) — Covers Cai Lun (105 CE), transmission through Samarkand and Baghdad, water-powered stampers, and Fabriano gelatin sizing and watermarks.
- [Paper Before Print: The History and Impact of Paper in the Islamic World (Jonathan M. Bloom, 2001)](https://yalebooks.yale.edu/book/9780300089554/paper-before-print/) (Yale University Press, paywalled/abstract) — Standard scholarly account of Islamic rag-paper diffusion from Samarkand and Baghdad to Mediterranean Europe.
- [Paper in East Asia and the Silk Road](https://idp.bl.uk/) (International Dunhuang Programme / British Library, free) — Primary archival collections of early Chinese and Central Asian paper manuscripts.

---

<a id="printing"></a>
### Printing

![Printing](../public/art/breakthroughs/printing.webp)

**Era:** 868 – 1455 · **Places:** Dunhuang · Bianjing · Cheongju · Mainz · **Length:** 228 words (~1.0 min)

**Unlock (planned):** Buy a fourth plan slot (`fourth_plan_slot`) — Pay gold to open a fourth planned slot on today's turn.  
**Spark:** Ship a release (`release`)

> **Hook:** Movable metal type was printing Buddhist teachings in Korea seventy-eight years before Gutenberg cast his Bible in Mainz.
>
> **Nugget:** Gutenberg's leap was an industrial system rather than a single gadget: a precision hand mold casting a lead-tin-antimony alloy, oil-based ink that clung to metal, and a converted screw press.

Carved woodblocks were reproducing entire books in China centuries before Europe knew the press. The Diamond Sutra, pulled from woodblocks on May 11, 868 CE and preserved in the Mogao Caves at Dunhuang, remains the world’s oldest complete dated printed book. Around 1040 in Northern Song China, the artisan Bi Sheng fashioned individual characters from baked clay and set them in iron frames over pine resin and wax. Because written Chinese uses thousands of distinct characters, woodblocks stayed faster for long runs, yet Korean craftsmen took movable type into bronze: in July 1377 at Heungdeok Temple in Cheongju, printers produced the Jikji, the oldest surviving book printed with movable metal type.

Around 1450 in Mainz, goldsmith Johannes Gutenberg assembled a mechanized system suited to Europe’s small alphabet. He paired an adjustable hand mold with a low-melting alloy of lead, tin, and antimony that did not shrink when cast, formulated sticky linseed-oil ink that adhered to metal, and adapted a wooden screw press to deliver crisp, even impressions onto rag paper. Within fifty years, print shops had spread across more than two hundred European cities, multiplying scientific tables, star charts, and vernacular pamphlets.

Print also brought sharp casualties. Typesetters handled lead alloy all day and suffered tremors, colic, and palsy from lead poisoning; scribes lost livelihoods; and rulers swiftly answered cheap pamphlets with licensing laws, censorship, and book burnings.

**Harms and people left out:** Compositors and typefounders suffered chronic lead poisoning from handling lead-antimony type; manuscript scribes lost work; and cheap mass print fueled both state censorship and rapid spread of propaganda and persecution.

<details>
<summary><strong>Next-morning check:</strong> What is the oldest surviving book printed with movable metal type?</summary>

- **A.** The Jikji, printed in Korea in 1377—nearly eight decades before Gutenberg's Bible. *(correct)*
- **B.** The 42-line Gutenberg Bible, printed in Mainz around 1455.
- **C.** The Diamond Sutra, printed at Dunhuang in 868 CE.
- **D.** Bi Sheng's Song dynasty almanac, printed in 1045.

The Diamond Sutra (868 CE) used woodblocks and Bi Sheng used ceramic type; Korea's Jikji (1377) is the oldest extant book printed with movable metal type.
</details>

**Sources**

- [Jikji: A Treasure of World Printing (1377)](https://www.bnf.fr/en/jikji-treasure-world-printing) (Bibliothèque nationale de France (BnF), free) — Official curatorial page from the library preserving the 1377 Cheongju movable metal type edition.
- [Printing Press — History of Printing](https://www.britannica.com/technology/printing-press) (Encyclopædia Britannica, free) — Covers East Asian woodblock printing, Bi Sheng, Korean metal type, and Gutenberg's integrated alloy, ink, and press.
- [The Diamond Sutra (868 CE)](https://www.bl.uk/collection-items/the-diamond-sutra) (British Library, free) — Curatorial overview of the world's earliest complete dated woodblock printed book.

---

<a id="mechanical-clock"></a>
### Mechanical Clock

![Mechanical Clock](../public/art/breakthroughs/mechanical-clock.webp)

**Era:** 1088 – 1656 · **Places:** Kaifeng · Northern Europe · The Hague · **Length:** 222 words (~1.0 min)

**Unlock (planned):** Buy one more build in Morning dispatch (`extra_dispatch_build`) — Pay gold to open one extra build slot in today's Morning dispatch list.  
**Spark:** Close three days (`close_days`)

> **Hook:** Two centuries before Europe built its first church tower clocks, Su Song erected a forty-foot astronomical tower in Kaifeng driven by a water-balance escapement and an endless iron chain.
>
> **Nugget:** Christiaan Huygens's 1656 pendulum clock slashed daily error from roughly fifteen minutes to fifteen seconds, turning time from a loose estimate into a measurable scientific instrument.

Sundials vanished under clouds and water clocks froze in northern winters. The heart of a mechanical clock is the escapement—a catch that stops a falling weight or turning wheel, lets it advance one counted step, and stops it again. In 1088, the Song dynasty polymath Su Song built a forty-foot astronomical clock tower in Kaifeng whose waterwheel held thirty-six scoop buckets. Counterweighted steelyard levers locked the wheel until a bucket filled to an exact weight, then tipped it forward a single notch, turning a rooftop bronze armillary sphere via the oldest recorded endless chain drive while wooden figures beat gongs to mark the hours.

By the late thirteenth century, European towns were hoisting all-mechanical iron clocks driven by hanging stone weights regulated by a verge-and-foliot escapement—a rocking rod catching a saw-toothed crown wheel. Early tower clocks had no faces at all; they simply rang bells across the market square and drifted by fifteen minutes a day. In 1656, Dutch mathematician Christiaan Huygens applied Galileo’s insight on pendulum swing to design the pendulum clock, built by Salomon Coster in The Hague, cutting daily error sixtyfold to roughly fifteen seconds.

Equal, clock-struck hours reshaped daily life. Textile merchants in Flanders and Italy installed work bells to regulate weavers’ shifts by fixed clock time instead of daylight, laying the groundwork for rigid industrial shift discipline.

**Harms and people left out:** Public work bells owned by urban merchant guilds replaced seasonal, task-paced daylight rhythms with strict, uniform clock-measured workdays and wage deductions for lateness.

<details>
<summary><strong>Next-morning check:</strong> What mechanical device inside both Su Song's tower and medieval European clocks turned steady force into regular, counted ticks?</summary>

- **A.** An escapement that repeatedly arrested and released the driving wheel one step at a time. *(correct)*
- **B.** A coiled brass mainspring wound once every lunar month.
- **C.** A mercury thermometer tube linked to a gear train.
- **D.** A magnetized iron needle floating over a bronze dial.

An escapement converts continuous driving force (water-filled buckets or falling weights) into discrete, uniform steps.
</details>

**Sources**

- [Clock — History of Mechanical Timekeeping](https://www.britannica.com/technology/clock) (Encyclopædia Britannica, free) — Covers Su Song's water-balance escapement, medieval verge-and-foliot tower clocks, and Huygens's 1656 pendulum clock.
- [Christiaan Huygens and the Pendulum Clock](https://www.britannica.com/biography/Christiaan-Huygens) (Encyclopædia Britannica, free) — Details Huygens's 1656 pendulum invention with Salomon Coster and his 1673 Horologium Oscillatorium.
- [Revolution in Time: Clocks and the Making of the Modern World (David S. Landes, 2000)](https://www.hup.harvard.edu/books/9780674002821) (Harvard University Press, paywalled/abstract) — Classic economic history of Su Song, European merchant work bells, and time discipline.

---

<a id="distillation"></a>
### Distillation

![Distillation](../public/art/breakthroughs/distillation.webp)

**Era:** c. 800 – 1300 · **Places:** Alexandria · Kufa · Baghdad · Rayy · Bologna · **Length:** 205 words (~0.9 min)

**Unlock (planned):** Swap one batch you're offered (`swap_batch`) — Trade one batch on the review desk for another waiting batch (cannot skip the riskiest batch two days in a row).  
**Spark:** Correctly find a problem in a batch (`find_problem`)

> **Hook:** The words alembic and alcohol still carry Arabic footprints from Baghdad and Rayy, where glass stills separated rosewater, lamp fuel, and mineral acids centuries before European spirits.
>
> **Nugget:** Using glass alembics in ninth- and tenth-century Baghdad and Rayy, al-Kindi wrote over a hundred distilled perfume recipes and al-Razi distilled crude petroleum into clear lamp naphtha and isolated mineral acids.

Boiling a mixture and catching its cooled vapor lets chemists pull substances apart by boiling point alone. Clay extraction pots existed in ancient Mesopotamia, and in Roman Alexandria Maria the Jewess and Zosimos described multi-spouted stills. It was during the Islamic Golden Age, however, that distillation became a disciplined workshop and laboratory technology.

Works linked to Jabir ibn Hayyan in eighth-century Kufa and Baghdad refined the blown-glass alembic—al-inbiq—whose domed cap condensed rising vapor and funneled it cleanly down a long beak into a cooled flask. In ninth-century Baghdad, Abu Yusuf Ya'qub ibn Ishaq al-Kindi compiled more than a hundred recipes for distilled floral oils and aromatic waters. A generation later in Rayy and Baghdad, physician-chemist Abu Bakr al-Razi cataloged glass, copper, and clay stills, distilled crude oil into white naphtha for lamps, and dry-distilled vitriol salts to make corrosive mineral acids. Translated into Latin in the twelfth century and paired with water-cooled coiled condensers described in Bologna by Taddeo Alderotti, the still opened the door to pharmaceutical tinctures, chemical solvents, and later petroleum refining.

Concentrated distilled liquor carried a darker trajectory: high-proof rum distilled from Caribbean sugar molasses became a key trade good in the transatlantic slave trade and devastated Indigenous communities across colonized lands.

**Harms and people left out:** Distilling high-proof rum from Caribbean molasses became entangled with enslaved sugar plantations and the transatlantic slave trade, while concentrated spirits caused severe harm in colonized Indigenous communities.

<details>
<summary><strong>Next-morning check:</strong> What physical property allows a still and alembic to separate two liquids mixed in the same flask?</summary>

- **A.** Their different boiling points, so the more volatile liquid vaporizes and condenses first. *(correct)*
- **B.** Their different colors when illuminated through clear glass.
- **C.** Their different magnetic pull against a copper coil.
- **D.** Their tendency to freeze into separate layers in warm brine.

Distillation heats a mixture so the component with the lower boiling point vaporizes first, rises into the alembic dome, and condenses into a separate receiver.
</details>

**Sources**

- [Distillation — History and Principles](https://www.britannica.com/science/distillation) (Encyclopædia Britannica, free) — Explains the physics of boiling-point separation and historical apparatus from Alexandria and the Islamic world to Europe.
- [Al-Razi (Rhazes)](https://www.britannica.com/biography/al-Razi) (Encyclopædia Britannica, free) — Details al-Razi's empirical chemical apparatus, distillation of petroleum, and mineral acid preparation.
- [Jabir ibn Hayyan](https://www.britannica.com/biography/Jabir-ibn-Hayyan) (Encyclopædia Britannica, free) — Overview of the Jabirian corpus, the alembic, and systematic laboratory operations.

---

<a id="glass-lenses"></a>
### Glass Lenses

![Glass Lenses](../public/art/breakthroughs/glass-lenses.webp)

**Era:** c. 1021 – 1670s · **Places:** Cairo · Murano (Venice) · Pisa · Delft · **Length:** 209 words (~0.9 min)

**Unlock (planned):** See tomorrow's decrees tonight (`preview_tomorrow_decrees`) — Preview tomorrow morning's council decrees when closing the day.  
**Spark:** Finish a scout or research task (`scout_or_research`)

> **Hook:** Working under house arrest in Cairo, Ibn al-Haytham proved light enters the eye rather than shooting out of it—and Venetian glassmakers on Murano turned that insight into clear crystal lenses.
>
> **Nugget:** Spectacles added roughly fifteen years of working eyesight to medieval scholars, weavers, and instrument makers—and stacked two lenses in a tube to reveal both Jupiter's moons and bacteria in a drop of pond water.

For a thousand years, Greek thinkers argued over whether eyes saw by projecting invisible rays outward. Between 1011 and 1021 in Cairo, Ibn al-Haytham settled the question in his seven-volume Book of Optics. Using darkened pinhole chambers, candles, and curved glass segments, he showed that light travels in straight lines from objects into the eye and bends predictably through glass.

When Latin translations reached Italy, artisans turned hemisphere reading stones into wearable eyeglasses around 1285 in northern Italy, extending the working years of aging scribes, tailors, and jewelers. Better lenses demanded clearer glass. On the Venetian island of Murano around 1450, master glassmaker Angelo Barovier purified plant-ash alkali and added manganese dioxide to neutralize green iron tints, creating colorless cristallo. Once Dutch spectacle makers paired lenses in a tube around 1608, Galileo revealed mountains on the Moon and moons circling Jupiter, while in the 1670s Delft draper Antonie van Leeuwenhoek ground tiny single glass beads so clear he became the first person to see living bacteria.

Optical mastery came with strict captivity and toxic work. Venice moved all furnaces to Murano in 1291 and threatened master glassmakers with arrest—or assassination—if they carried their recipes abroad, while grinders and furnace workers inhaled fine silica dust and lead and arsenic fumes.

**Harms and people left out:** The Venetian Republic confined Murano glassmakers to the island under severe penalties for emigrating with trade secrets, while glasshouse workers and lens grinders suffered silicosis and lead and arsenic poisoning.

<details>
<summary><strong>Next-morning check:</strong> What long-standing mistake about human vision did Ibn al-Haytham overturn in his Book of Optics?</summary>

- **A.** The belief that human eyes see by shooting rays of light outward onto objects. *(correct)*
- **B.** The belief that glass bends red light more strongly than violet light.
- **C.** The belief that magnifying stones only work in sunlight.
- **D.** The belief that nearsightedness could be cured by drinking mineral water.

Using camera obscura experiments, Ibn al-Haytham proved intromission: light reflects off objects and enters the eye, rather than being emitted by the eye.
</details>

**Sources**

- [Ibn al-Haytham](https://www.britannica.com/biography/Ibn-al-Haytham) (Encyclopædia Britannica, free) — Covers Kitab al-Manazir (Book of Optics, 1011–1021), intromission theory, camera obscura, and Latin transmission.
- [Venetian Glass — Cristallo and Murano](https://www.metmuseum.org/essays/venetian-glass) (The Metropolitan Museum of Art, free) — Curatorial history of Murano relocation (1291), Angelo Barovier's cristallo (c. 1450), and Venetian secrecy laws.
- [Antonie van Leeuwenhoek](https://www.britannica.com/biography/Antonie-van-Leeuwenhoek) (Encyclopædia Britannica, free) — History of single-lens bead microscopes and the first observations of microorganisms.

---

<a id="blast-furnace"></a>
### Blast Furnace

![Blast Furnace](../public/art/breakthroughs/blast-furnace.webp)

**Era:** c. 200 BCE – 1709 · **Places:** Han China · Lapphyttan (Sweden) · Coalbrookdale · **Length:** 216 words (~1.0 min)

**Unlock (planned):** Raise two wonders in one region (`two_wonders_region`) — Break ground on a second wonder in a region while another is still rising.  
**Spark:** Clear a repair errand (`repair_errand`)

> **Hook:** Han Chinese ironmasters were tapping rivers of molten cast iron more than a thousand years before Europe built its first blast furnace in Sweden.
>
> **Nugget:** In 1709 at Coalbrookdale, Abraham Darby swapped charcoal for baked coal (coke), breaking the forest bottleneck and making iron cheap enough to cast bridges and steam cylinders.

Early iron bloomeries never reached iron’s melting point; smiths had to hammer out solid lumps one batch at a time. By the Han dynasty in China, ironmasters built tall clay-and-brick shaft furnaces fed by water-powered double-acting piston bellows that pushed air continuously on both forward and back strokes. Higher heat and longer contact with burning charcoal let the iron absorb 2 to 4 percent carbon, dropping its melting point so liquid cast iron poured straight from the base into molds for plowshares, cauldrons, and salt-evaporating pans.

True blast furnaces reached Europe much later. Archaeology places one of the earliest at Lapphyttan in Sweden in the twelfth century, and the design spread through the Walloon ironworks to Britain. Yet European furnaces faced a ceiling: smelting a single ton of pig iron burned acres of coppiced timber into charcoal. In 1709 at Coalbrookdale in Shropshire, Quaker ironmaster Abraham Darby I succeeded where others failed by fueling his furnace with low-sulfur coke, coal baked in ovens to drive off impurities. Coke was strong enough to support taller furnace columns without crushing, launching cheap structural iron for steam engines and the 1779 Iron Bridge.

The shift to coke bound metallurgy to deep coal mining, bringing fatal pit explosions, child haulers in narrow seams, smoke-choked valleys, and abundant cheap cast-iron cannon.

**Harms and people left out:** Charcoal furnaces stripped woodlands before coke-fired iron tied industry to dangerous deep coal mines employing children, filled iron valleys with coal smoke, and made heavy cast-iron artillery cheap.

<details>
<summary><strong>Next-morning check:</strong> Why did Abraham Darby's 1709 switch from charcoal to coke let blast furnaces grow much larger?</summary>

- **A.** Coke did not depend on shrinking forests and was structurally strong enough to support taller, heavier loads of ore without crushing. *(correct)*
- **B.** Coke burned cooler than charcoal so brick walls lasted longer.
- **C.** Coke contained natural copper that prevented iron from rusting.
- **D.** Coke eliminated the need for air bellows altogether.

Baking coal into coke drove off sulfur while producing a porous, rigid carbon fuel that could carry tall furnace burdens without collapsing and freed ironworks from timber limits.
</details>

**Sources**

- [Blast Furnace](https://www.britannica.com/technology/blast-furnace) (Encyclopædia Britannica, free) — Explains blast-furnace chemistry, Chinese cast-iron origins, European adoption, and coke smelting.
- [Abraham Darby](https://www.britannica.com/biography/Abraham-Darby) (Encyclopædia Britannica, free) — Account of Darby's 1709 coke-fired blast furnace at Coalbrookdale and its industrial consequences.
- [Ironbridge Gorge (Coalbrookdale)](https://whc.unesco.org/en/list/371/) (UNESCO World Heritage Centre, free) — Historical record of Darby's 1709 Old Furnace and the industrial landscape of Coalbrookdale.

---

<a id="age-3-lanterns"></a>
## Age 3 · Age of Lanterns (About 1770 to 1830)

Quantitative balances, hollow-wick lamps, artificial alkali, steam condensers, bleaching powder, and galvanic batteries turned workshop craft into heavy chemical and power engineering.

Era theme: [`public/audio/breakthroughs/lanterns.mp3`](../public/audio/breakthroughs/lanterns.mp3)

| # | Breakthrough | Era | Unlock (`status`) | Spark |
| --- | --- | --- | --- | --- |
| 1 | [The Argand Lamp](#argand-lamp) | 1780 – 1784 | Share light between linked cities (`shared_light`, planned) | Finish a day with every waking city lit |
| 2 | [Oxygen & Combustion](#oxygen) | 1771 – 1789 | Quantitative Check (`weigh_evidence`, proposed) | Have three verdicts hold up |
| 3 | [Soda from Salt](#soda-from-salt) | 1791 – 1863 | Alkali Inspectorate (`scrubber_tower`, proposed) | Repair broken CI or a package check alert |
| 4 | [The Separate Condenser](#steam-condenser) | 1765 – 1776 | Separate Condenser (`carry_steam`, proposed) | Finish a full three-task turn plan |
| 5 | [Chlorine Bleaching](#chlorine-bleaching) | 1774 – 1799 | Bleachhouse Speed (`rapid_triage`, proposed) | Finish or delete five old branches |
| 6 | [The Voltaic Pile & Electrochemistry](#voltaic-pile) | 1800 – 1808 | Steady Current (`steady_current`, proposed) | Work in the same city on three separate days |

<a id="argand-lamp"></a>
### The Argand Lamp

![The Argand Lamp](../public/art/breakthroughs/argand-lamp.webp)

**Era:** 1780 – 1784 · **Places:** Geneva · Paris · Birmingham · London · **Length:** 213 words (~1.0 min)

**Unlock (planned):** Share light between linked cities (`shared_light`) — Each lit city can pause fading in one linked city (or map neighbor) without lifting mist or paying unearned tribute.  
**Spark:** Finish a day with every waking city lit (`radiant_day`)

> **Hook:** A hollow circular wick inside a glass chimney fed air to both sides of the flame, turning a smoky oil lamp into ten candles' worth of clean light.
>
> **Nugget:** Argand lamps made lighthouses visible miles farther out at sea and let people read easily after sunset—while triggering a surge in deep-ocean whale hunting to supply clean-burning sperm oil.

For millennia, an oil lamp’s solid wick starved the core of its own flame of oxygen, throwing off yellow soot and barely outshining a single tallow candle. Between 1780 and 1784, Geneva physicist and distiller Aimé Argand solved the problem by thinking like a combustion engineer. He rolled the wick into a hollow tube mounted between two brass cylinders so air rushed up through the center of the flame as well as around its outside, then slipped a clear glass chimney over the burner to pull a brisk, steady updraft. Because thick oils would not climb far by capillary action alone, Argand hung the oil reservoir beside the burner for gravity feed.

The result burned smokeless and six to ten times brighter than an ordinary candle. Partnering with Matthew Boulton and James Watt in Birmingham, Argand patented the lamp in Britain in 1784. Fitted with parabolic reflectors, Argand burners transformed coastal lighthouses, illuminated theater stages, and let artisans and readers like Thomas Jefferson work comfortably after dusk.

Brighter nights brought steep costs. Parisian pharmacist Antoine-Arnoult Quinquet copied the design in France and saw his own name attached to it, leaving Argand financially ruined; factories used brighter lamps to stretch night shifts longer; and appetite for clear-burning lamp fuel drove brutal nineteenth-century whaling booms.

**Harms and people left out:** Patent piracy by Quinquet ruined Argand financially; brighter lighting let mills extend grueling night shifts; and heavy demand for clean lamp oil accelerated industrial whale hunting.

<details>
<summary><strong>Next-morning check:</strong> Why did Aimé Argand's lamp burn far brighter and cleaner than earlier oil lamps?</summary>

- **A.** A hollow cylindrical wick and glass chimney fed oxygen to both the inside and outside of the flame. *(correct)*
- **B.** It burned pressurized hydrogen gas stored in a brass tank.
- **C.** It coated cotton wicks in white phosphorus so they glowed without oil.
- **D.** It used a spinning bellows connected to a clockwork spring.

Double airflow across a hollow circular wick, accelerated by the draft of a glass chimney, achieved far more complete, soot-free combustion.
</details>

**Sources**

- [Argand Lamp](https://www.britannica.com/technology/Argand-lamp) (Encyclopædia Britannica, free) — Explains Argand's 1780–1784 hollow wick, glass chimney, gravity reservoir, and lighthouse adoption.
- [Ami Argand — Scientist of the Day](https://www.lindahall.org/about/news/scientist-of-the-day/ami-argand/) (Linda Hall Library of Science, Engineering & Technology, free) — Biographical and technical profile covering Boulton & Watt, Quinquet, Thomas Jefferson, and whale-oil demand.

---

<a id="oxygen"></a>
### Oxygen & Combustion

![Oxygen & Combustion](../public/art/breakthroughs/oxygen.webp)

**Era:** 1771 – 1789 · **Places:** Uppsala · Bowood (Wiltshire) · Paris · **Length:** 237 words (~1.1 min)

**Unlock (proposed):** Quantitative Check (`weigh_evidence`) — Pin one extra high-risk file cue at the top of the review desk before giving a verdict.  
**Spark:** Have three verdicts hold up (`verdicts_held`)

> **Hook:** Three chemists in three countries shared one discovery: Scheele made oxygen first, Priestley published it first, and Antoine and Marie-Anne Lavoisier proved what burning actually is.
>
> **Nugget:** By weighing sealed flasks before and after heating metals, the Lavoisiers proved burning does not release a mystical fluid—it combines matter with a gas from the air while total mass stays constant.

Through most of the eighteenth century, chemists explained fire with phlogiston, an invisible substance thought to flee burning wood and rusting metal. One stubborn measurement refused to fit: roasted metals grew heavier instead of lighter. Around 1771 in Uppsala, Swedish apothecary Carl Wilhelm Scheele heated saltpeter and mercuric oxide and bottled a gas he called fire air, though publisher delays held back his book until 1777. In August 1774 at Bowood House in England, Joseph Priestley focused sunlight through a burning lens onto mercuric oxide and collected the same gas, watching candles blaze fiercely and a mouse stay lively inside it. Still loyal to phlogiston, Priestley called it dephlogisticated air and described his results over dinner in Paris to Antoine Lavoisier.

Lavoisier and his collaborator and wife, Marie-Anne Paulze Lavoisier, brought precision balances to the puzzle. Marie-Anne translated English rivals’ papers, ran laboratory logs, and engraved the meticulous apparatus plates for their 1789 Elementary Treatise of Chemistry. Weighing sealed vessels before and after heating, they proved combustion and animal respiration both consume an element from air, which Lavoisier named oxygen, and that mass is strictly conserved.

Their science sat inside deep social contradictions. Lavoisier funded his state-of-the-art laboratory through a lucrative seat in France’s hated private tax-collection monopoly, the Ferme Générale, a role that led him to the guillotine during the Terror in 1794, while Marie-Anne’s scientific partnership went largely uncredited on the title pages for centuries.

**Harms and people left out:** Antoine Lavoisier's laboratory wealth came from France's predatory private tax-farming system (leading to his execution in 1794), and Marie-Anne Lavoisier's experimental and editorial partnership was omitted from formal authorship.

<details>
<summary><strong>Next-morning check:</strong> Which experimental observation directly undermined the old phlogiston theory of burning?</summary>

- **A.** Metals gained weight when roasted in air rather than losing weight. *(correct)*
- **B.** Candles went out immediately when placed inside a glass jar.
- **C.** Water boiled at a higher temperature on mountaintops.
- **D.** Mercuric oxide turned blue whenever exposed to sunlight.

If burning released phlogiston, roasted metals should have grown lighter; weighing sealed vessels proved they gained mass by combining with oxygen from the air.
</details>

**Sources**

- [Antoine-Laurent Lavoisier](https://www.sciencehistory.org/education/scientific-biographies/antoine-laurent-lavoisier/) (Science History Institute, free) — Covers Lavoisier's quantitative revolution, oxygen, Marie-Anne Paulze Lavoisier, and the Ferme Générale.
- [Joseph Priestley and the Discovery of Oxygen](https://www.acs.org/education/whatischemistry/landmarks/josephpriestleyoxygen.html) (American Chemical Society National Historic Chemical Landmarks, free) — Documents Priestley's August 1774 experiment, Scheele's priority, and the Paris meeting with Lavoisier.
- [Oxygen — Discovery](https://www.britannica.com/science/oxygen) (Encyclopædia Britannica, free) — Concise synthesis of Scheele, Priestley, and Lavoisier's roles in overturning phlogiston.

---

<a id="soda-from-salt"></a>
### Soda from Salt

![Soda from Salt](../public/art/breakthroughs/soda-from-salt.webp)

**Era:** 1791 – 1863 · **Places:** Saint-Denis · Liverpool · Widnes · **Length:** 219 words (~1.0 min)

**Unlock (proposed):** Alkali Inspectorate (`scrubber_tower`) — Compare the hidden catch forecast on all offered decrees side by side before proclaiming.  
**Spark:** Repair broken CI or a package check alert (`clear_ci`)

> **Hook:** Nicolas Leblanc turned common salt into the soda ash that powered glass, soap, and textiles—and its choking acid clouds forced Britain to pass the first modern environmental law.
>
> **Nugget:** To curb hydrochloric acid clouds pouring out of Leblanc soda factories around Liverpool, Britain's Alkali Act of 1863 mandated 95% gas scrubbing and created the world's first national pollution inspectorate.

Eighteenth-century glassmakers, bleachers, and soap boilers all depended on soda ash—sodium carbonate—harvested by burning scarce Spanish coastal plants or North American forests. When wartime blockades cut off imports, the French Academy of Sciences offered a prize for making soda directly from sea salt. In 1791, physician Nicolas Leblanc patented a two-step route and built a works at Saint-Denis: heat common salt with sulfuric acid to form salt cake (sodium sulfate), then roast that cake with crushed limestone and coal to yield black ash, from which pure soda leached out in water.

Revolutionary turmoil ruined Leblanc: the state seized his patent, his patron was guillotined, and Leblanc died impoverished by suicide in 1806. Across the Channel, however, after Britain repealed its salt tax, Irish-born industrialist James Muspratt scaled the Leblanc process in Liverpool in 1823, turning Lancashire into the cradle of heavy inorganic chemical manufacturing.

The ecological toll was devastating. Step one vented billowing clouds of hydrochloric acid gas straight up factory chimneys, scorching orchards, killing livestock, and searing lungs across Widnes and St Helens, while heaps of sulfurous solid waste oozed yellow runoff. Outrage finally pushed Parliament to pass the Alkali Act of 1863, ordering works to trap 95 percent of their acid gas in packed water-absorption towers like William Gossage’s and establishing the world’s first national environmental inspectorate.

**Harms and people left out:** Leblanc died destitute after losing his patent, while British alkali works blanketing Lancashire in hydrochloric acid gas and sulfurous solid waste ruined farms and workers' lungs before prompting the 1863 Alkali Act.

<details>
<summary><strong>Next-morning check:</strong> What landmark 1863 law was forced into existence by hydrochloric acid clouds from Leblanc soda factories?</summary>

- **A.** Britain's Alkali Act of 1863, which required factories to capture 95% of their acid gas. *(correct)*
- **B.** The Salt Monopoly Repeal Act, which banned importing sea salt.
- **C.** The Factory Lighting Act, which outlawed coal-fired furnaces after dark.
- **D.** The Royal Patent Charter, which returned Leblanc's factory to his heirs.

Severe acid-gas blight around Liverpool, Widnes, and St Helens led Parliament to pass the 1863 Alkali Act and appoint the first national industrial pollution inspectors.
</details>

**Sources**

- [Leblanc Process](https://www.britannica.com/technology/Leblanc-process) (Encyclopædia Britannica, free) — Explains the two-stage salt-cake and black-ash reactions, Leblanc's 1791 patent, and Muspratt's British expansion.
- [Alkali Act of 1863](https://www.britannica.com/topic/Alkali-Act) (Encyclopædia Britannica, free) — Documents the 95% HCl condensation mandate, Gossage towers, and the birth of the Alkali Inspectorate.

---

<a id="steam-condenser"></a>
### The Separate Condenser

![The Separate Condenser](../public/art/breakthroughs/steam-condenser.webp)

**Era:** 1765 – 1776 · **Places:** Glasgow · Birmingham · Bersham · **Length:** 206 words (~0.9 min)

**Unlock (proposed):** Separate Condenser (`carry_steam`) — Keep half an unfinished wonder's progress warm if you shift builders to a newly opened site.  
**Spark:** Finish a full three-task turn plan (`full_plan`)

> **Hook:** James Watt's separate condenser cut steam-engine coal use by three-quarters—yet it sat stalled for years until cannon-maker John Wilkinson built a boring mill accurate enough to seal the cylinder.
>
> **Nugget:** Thermodynamic insight alone could not build the Watt steam engine; precision metalworking from John Wilkinson's 1775 horizontal boring bar finally machined cylinders round to the thickness of a worn shilling.

Thomas Newcomen’s 1712 atmospheric engine already pumped water out of flooded coal pits, but it wasted vast heat. Every single stroke filled its iron cylinder with live steam and then sprayed cold water straight inside to collapse the steam into a vacuum—cooling the metal walls that the next stroke had to reheat from scratch. While repairing a miniature Newcomen model at the University of Glasgow, instrument maker James Watt measured that three-quarters of the steam vanished just warming the cylinder.

On a walk across Glasgow Green in May 1765, Watt hit on the separate condenser: keep the main cylinder permanently steam-jacketed and hot, and vent spent steam into a second, continuously cooled vessel. Even with Matthew Boulton’s backing at Birmingham’s Soho Manufactory in 1775, full-scale prototypes leaked steam past lopsided cast cylinders. Ironmaster John Wilkinson broke the impasse in 1775 with a rigid horizontal boring mill originally engineered to drill accurate cast-iron cannon barrels. Paired with rotary gearing, Boulton & Watt engines freed mills from fast-flowing rivers and let factories rise inside coal-fed cities.

Portable coal power reshaped work and air alike. Urban smokestacks blackened industrial skies, early high-pressure boilers ruptured with fatal blasts, and steam-driven mills locked men, women, and children to relentless machine speeds.

**Harms and people left out:** Steam-powered factories accelerated urban coal pollution, exposed engine tenders to fatal boiler explosions, and concentrated harsh, child-employing factory regimes inside coal towns.

<details>
<summary><strong>Next-morning check:</strong> Why did Thomas Newcomen's earlier steam engine burn roughly four times as much coal as Watt's design?</summary>

- **A.** It sprayed cold water into the main power cylinder on every stroke, wasting steam reheating the metal walls. *(correct)*
- **B.** Its wooden boiler lost heat through unsealed iron rivets.
- **C.** It burned raw peat instead of baked coke.
- **D.** It lacked a valve to admit fresh air beneath the piston.

Separating the cold condensing chamber let Watt keep the main working cylinder continuously hot, saving roughly 75% of the fuel.
</details>

**Sources**

- [James Watt](https://www.britannica.com/biography/James-Watt) (Encyclopædia Britannica, free) — Details the 1765 separate condenser, partnership with Matthew Boulton, and fuel savings over Newcomen's engine.
- [John Wilkinson](https://www.britannica.com/biography/John-Wilkinson) (Encyclopædia Britannica, free) — Explains how Wilkinson's 1775 cannon-boring machine gave Watt precision iron cylinders.
- [James Watt and the Separate Condenser](https://blog.sciencemuseum.org.uk/james-watt-and-the-separate-condenser/) (Science Museum Group (UK), free) — Curatorial story of Watt's workshop, Old Bess, and steam industrialization.

---

<a id="chlorine-bleaching"></a>
### Chlorine Bleaching

![Chlorine Bleaching](../public/art/breakthroughs/chlorine-bleaching.webp)

**Era:** 1774 – 1799 · **Places:** Uppsala · Paris · Glasgow (St Rollox) · **Length:** 214 words (~1.0 min)

**Unlock (proposed):** Bleachhouse Speed (`rapid_triage`) — Combine stale branch errands across two quiet cities into one agent brief.  
**Spark:** Finish or delete five old branches (`clear_branches`)

> **Hook:** Charles Tennant's solid bleaching powder shrank textile whitening from six months on grassy bleachfields to a single afternoon, turning St Rollox in Glasgow into the world's largest chemical works.
>
> **Nugget:** Before chemical bleaching, Britain's mechanized cotton looms were bottlenecked by a shortage of sunny meadowland; passing chlorine gas over dry slaked lime solved the transport hazard and broke the bottleneck overnight.

Power looms could spin and weave mountains of gray cotton cloth, yet whitening it still took up to six months of boiling in plant-ash lye, steeping in sour buttermilk, and laying yards of fabric across sunny pastures called bleachfields. Land simply ran out. In 1774, Carl Wilhelm Scheele noticed that a choking yellow-green gas made from hydrochloric acid and manganese dioxide stripped color from leaves and flowers. A decade later in Paris, Claude-Louis Berthollet harnessed that gas to whiten linen in hours, absorbing it in potash to make liquid Javel water, though the solution was weak, costly, and ruined workers’ lungs whenever fumes escaped.

Scottish weaver-turned-chemist Charles Tennant cracked the shipping problem in 1799. By passing chlorine gas over cheap, dry slaked lime in sealed lead-lined chambers, he produced solid calcium hypochlorite, or bleaching powder, that packed cleanly into oak casks. His St Rollox works in Glasgow grew into the largest chemical plant in the world, complete with a towering 133-meter chimney built to push acid smoke above the rooftops.

Speed came at a brutal human cost. Inside bleachhouses, laborers breathing chlorine gas suffered chronic bronchitis and rotted teeth, spent lime fouled Scottish rivers, and Britain’s surging cotton output fed an insatiable demand for raw fiber picked by enslaved people across the American South.

**Harms and people left out:** Bleach-works laborers suffered severe lung and dental damage from escaping chlorine gas, waste streams polluted rivers, and faster cotton finishing directly fueled demand for slave-grown cotton.

<details>
<summary><strong>Next-morning check:</strong> What industrial problem did Charles Tennant solve in 1799 by passing chlorine gas over dry slaked lime?</summary>

- **A.** He turned hazardous, hard-to-ship chlorine liquor into stable, transportable solid bleaching powder. *(correct)*
- **B.** He discovered how to weave cotton threads that were naturally white.
- **C.** He replaced coal with hydroelectricity at Glasgow textile mills.
- **D.** He eliminated the need for hydrochloric acid in Leblanc soda works.

Liquid chlorine bleaches were corrosive, unstable, and expensive to ship; calcium hypochlorite powder packed safely into casks and scaled across the textile industry.
</details>

**Sources**

- [Charles Tennant](https://www.britannica.com/biography/Charles-Tennant) (Encyclopædia Britannica, free) — Documents Tennant's 1799 bleaching powder patent and the rise of St Rollox Chemical Works in Glasgow.
- [Claude-Louis Berthollet](https://www.britannica.com/biography/Claude-Louis-Berthollet) (Encyclopædia Britannica, free) — Covers Berthollet's 1785 application of Scheele's chlorine to textile bleaching and Eau de Javel.

---

<a id="voltaic-pile"></a>
### The Voltaic Pile & Electrochemistry

![The Voltaic Pile & Electrochemistry](../public/art/breakthroughs/voltaic-pile.webp)

**Era:** 1800 – 1808 · **Places:** Como · London (Royal Institution) · **Length:** 195 words (~0.9 min)

**Unlock (proposed):** Steady Current (`steady_current`) — Earn a small extra progress charge on consecutive mornings with a held-up verdict.  
**Spark:** Work in the same city on three separate days (`steady_city`)

> **Hook:** Stacking alternating discs of zinc, copper, and brine-soaked cardboard gave science its first continuous electric current—and within eight years Humphry Davy used it to rip six new elements out of stubborn salts.
>
> **Nugget:** Before 1800, electricity was a fleeting spark from a Leyden jar; within weeks of Alessandro Volta's letter to London, chemists split water into hydrogen and oxygen and launched industrial electrochemistry.

Throughout the eighteenth century, electrical machines produced only brief cracks of static lightning—spectacular in parlors, useless for sustained work. Disagreeing with Luigi Galvani’s claim that twitching frog legs proved animal electricity, Italian physicist Alessandro Volta stacked alternating discs of zinc and copper separated by cloth or cardboard soaked in saltwater. In March 1800, he wrote to the Royal Society in London announcing a column that delivered a steady, continuous current: the world’s first battery.

Chemists seized on the voltaic pile immediately. Within six weeks, William Nicholson and Anthony Carlisle used one in London to split water into hydrogen and oxygen gas. At the Royal Institution, Humphry Davy wired together colossal trough batteries of hundreds of plates and turned electricity directly onto molten potash and soda. In October 1807, silvery globules of potassium burst into lilac flame at his negative electrode, followed days later by sodium; by 1808 he had isolated calcium, magnesium, barium, and strontium—proving that chemical bonds themselves are electrical.

Early electrochemistry ran on corrosive sulfuric-acid troughs and toxic mercury contacts that injured experimenters, including Davy himself in severe laboratory blasts, while laying the blueprint for the energy-hungry electrolytic smelters of the coming century.

**Harms and people left out:** Early acid-trough batteries and mercury electrodes exposed experimenters and assistants to corrosive fumes, heavy-metal toxicity, and explosive gas mixtures while founding high-energy electrolytic extraction.

<details>
<summary><strong>Next-morning check:</strong> How did Alessandro Volta's 1800 pile fundamentally differ from earlier electrostatic machines and Leyden jars?</summary>

- **A.** It produced a steady, continuous electric current rather than a brief single discharge. *(correct)*
- **B.** It generated electricity by spinning magnets inside copper wire coils.
- **C.** It stored sunlight inside glass spheres filled with salt water.
- **D.** It ran without any metal parts or wet electrolyte.

Volta's stacked dissimilar metals and brine-soaked separators delivered sustained current, enabling electrolysis of water and molten salts.
</details>

**Sources**

- [Alessandro Volta](https://www.britannica.com/biography/Alessandro-Volta) (Encyclopædia Britannica, free) — History of the Galvani debate and Volta's March 1800 announcement of the voltaic pile.
- [Sir Humphry Davy (1778–1829)](https://www.rigb.org/explore-science/explore/person/sir-humphry-davy-1778-1829) (The Royal Institution, free) — Documents Davy's 1807–1808 isolation of potassium, sodium, and alkaline-earth metals.
- [Humphry Davy](https://www.sciencehistory.org/education/scientific-biographies/humphry-davy/) (Science History Institute, free) — Biographical overview of Davy's electrolysis breakthroughs and laboratory hazards.

---

<a id="age-4-sails"></a>
## Age 4 · Age of Sails (About 1830 to 1860)

Industrial catalysis, vulcanized polymers, coal-tar dyes, pneumatic steel, mineral fertilizers, and gutta-percha undersea cables knitted continents and chemical supply chains together.

Era theme: [`public/audio/breakthroughs/sails.mp3`](../public/audio/breakthroughs/sails.mp3)

| # | Breakthrough | Era | Unlock (`status`) | Spark |
| --- | --- | --- | --- | --- |
| 1 | [Submarine Cables & Gutta-Percha](#submarine-telegraph) | 1843 – 1858 | Shared cargo across supply lines (`shared_cargo`, planned) | Clear a dependency resupply errand |
| 2 | [Sulfuric Acid by the Contact Process](#contact-sulfuric-acid) | 1831 – 1890s | Gas Scrubber (`catalyst_guard`, proposed) | Patch a security advisory or CVE errand |
| 3 | [Vulcanized Rubber](#vulcanized-rubber) | c. 1600 BCE – 1844 | Weatherproof Seals (`weatherproof_seal`, proposed) | Return to a project after a week away |
| 4 | [Mauve & Coal-Tar Dyes](#mauve) | 1856 | Aniline Banners (`synthetic_banners`, proposed) | Complete an exploratory or prototype task |
| 5 | [The Bessemer Converter](#bessemer-steel) | 1856 – 1860s | Steel Girders (`steel_girders`, proposed) | Advance a city past a major milestone |
| 6 | [Superphosphate Fertilizer](#superphosphate) | 1840 – 1843 | Rothamsted Trials (`field_trials`, proposed) | Write a Chronicle entry when closing the day |

<a id="submarine-telegraph"></a>
### Submarine Cables & Gutta-Percha

![Submarine Cables & Gutta-Percha](../public/art/breakthroughs/submarine-telegraph.webp)

**Era:** 1843 – 1858 · **Places:** Singapore · Malay Peninsula · Dover–Calais · North Atlantic · **Length:** 200 words (~0.9 min)

**Unlock (planned):** Shared cargo across supply lines (`shared_cargo`) — When a judged batch in a library holds up, each city that depends on it earns a share of cargo gold up to a daily limit.  
**Spark:** Clear a dependency resupply errand (`clear_resupply`)

> **Hook:** The Victorian undersea telegraph network worked only because Malay forest harvesters knew of gutta-percha—a tree latex that actually grew tougher in cold salt water.
>
> **Nugget:** Natural rubber rotted underwater, so every nineteenth-century ocean telegraph cable depended on gutta-percha sap—an insulation boom that felled tens of millions of mature rainforest trees across Malaya and Borneo.

Land telegraph lines raced beside railways in the 1840s, yet seawater shorted out every attempt to lay copper wire across a strait; natural rubber swelled and rotted in brine. The answer came from Southeast Asian forest craft. In 1843 in Singapore, Scottish surgeon William Montgomerie saw Malay artisans molding tool handles from getah perca, the thermoplastic latex of tropical Palaquium trees, and shipped samples to London. Michael Faraday tested the resin and found it an extraordinary electrical insulator that hardened cleanly in icy ocean depths.

After a fragile unarmored wire snapped off France in 1850, engineers laid an iron-sheathed, gutta-percha-insulated cable from Dover to Calais in 1851, linking London and Paris stock prices in minutes. In August 1858, ships spliced the first transatlantic cable across the abyssal plain; though over-voltage burned it out within weeks, William Thomson’s sensitive mirror galvanometer and sturdier cables made permanent ocean telegraphy routine by 1866.

Instant imperial communication exacted a steep ecological price. Unlike rubber trees, wild Palaquium trees yielded little sap by tapping, so harvesters felled mature giants wholesale across the Malay Peninsula, Sumatra, and Borneo—wiping out tens of millions of trees before colonial foresters intervened and synthetic polyethylene arrived in the next century.

**Harms and people left out:** Harvesting wild gutta-percha required cutting down whole mature Palaquium trees, clearing tens of millions across Southeast Asian rainforests while submarine cables tightened imperial commercial and military control.

<details>
<summary><strong>Next-morning check:</strong> Why did gutta-percha replace natural rubber as the insulator for nineteenth-century undersea telegraph cables?</summary>

- **A.** It resisted saltwater degradation and grew firmer under cold deep-sea pressure. *(correct)*
- **B.** It conducted electricity alongside the copper core.
- **C.** It could be harvested effortlessly from European pine trees.
- **D.** It kept marine ships from snagging cables with their anchors.

Natural rubber deteriorated in seawater, whereas Palaquium gutta-percha stayed electrically insulating and physically rigid in cold ocean water.
</details>

**Sources**

- [Gutta-Percha](https://www.britannica.com/science/gutta-percha) (Encyclopædia Britannica, free) — Explains Palaquium latex chemistry, William Montgomerie's 1843 introduction, and submarine cable insulation.
- [Communicating Underwater: Gutta-Percha and the Telegraph](https://www.sciencehistory.org/stories/magazine/communicating-underwater/) (Science History Institute, free) — Examines Malay craft origins, the 1851 Channel and 1858 Atlantic cables, and Southeast Asian Palaquium deforestation.
- [Gutta-Percha and the Transatlantic Cable](https://www.pbs.org/wgbh/americanexperience/features/cable-gutta-percha/) (PBS American Experience, free) — Accessible overview of gutta-percha's waterproof electrical insulation and Victorian harvesting.

---

<a id="contact-sulfuric-acid"></a>
### Sulfuric Acid by the Contact Process

![Sulfuric Acid by the Contact Process](../public/art/breakthroughs/contact-sulfuric-acid.webp)

**Era:** 1831 – 1890s · **Places:** Bristol · Ludwigshafen (BASF) · **Length:** 195 words (~0.9 min)

**Unlock (proposed):** Gas Scrubber (`catalyst_guard`) — Surface upstream security or dependency alerts one step earlier on the map.  
**Spark:** Patch a security advisory or CVE errand (`clear_cve`)

> **Hook:** A Bristol vinegar maker patented platinum-catalyzed sulfuric acid in 1831, yet factories failed to run it for fifty years until chemists found that trace arsenic in roasted ore was poisoning the platinum.
>
> **Nugget:** Sulfuric acid became the backbone of dyes, fertilizers, and refining—and solving arsenic poisoning of platinum catalysts at BASF taught chemical engineers that feed purification matters as much as the reactor itself.

Chemists long called sulfuric acid the king of chemicals because almost every heavy industry (alkali, fertilizers, explosives, metal pickling, and synthetic dyes) depended on it. Traditional lead-chamber plants produced bulky, dilute acid around 78 percent strength, too weak for the rising coal-tar dye industry. In 1831, Peregrine Phillips Jr., a vinegar manufacturer in Bristol, patented a cleaner idea: pass sulfur dioxide and air over heated platinum wire so they unite directly into sulfur trioxide, yielding fuming, concentrated acid.

Yet for half a century, every industrial trial stalled within days as the costly platinum mysteriously went dead. In the 1880s at BASF in Ludwigshafen, Rudolf Knietsch and his team hunted down the culprit: invisible traces of arsenic vapor carried off from roasted iron pyrite ore were binding permanently to the platinum surface, a classic case of catalyst poisoning. By building elaborate gas-washing, dust-settling, and drying towers upstream of the converter and carefully managing reaction heat, Knietsch turned Phillips’s 1831 sketch into continuous industrial catalysis. (Cheaper vanadium pentoxide later replaced platinum.)

Sulfuric acid plants remained perilous workplaces: acid burns, choking sulfur dioxide plumes from pyrite roasters, and arsenic-laced scrubber sludges scarred both plant hands and neighboring towns.

**Harms and people left out:** Roasting sulfide ores blanketed industrial districts in sulfur dioxide and arsenic dust, while acid leaks and arsenic-contaminated scrubber wastes caused severe burns and chronic poisoning among plant workers.

<details>
<summary><strong>Next-morning check:</strong> Why did industrial trials of Peregrine Phillips's 1831 contact process keep dying out for decades?</summary>

- **A.** Trace arsenic impurities from roasted pyrite ore poisoned the platinum catalyst surface. *(correct)*
- **B.** Platinum melted at the temperature needed to burn sulfur.
- **C.** Sulfur trioxide refused to dissolve in concentrated acid.
- **D.** Lead chambers corroded whenever pure oxygen entered the furnace.

Rudolf Knietsch at BASF discovered that trace arsenic dust in roaster gases irreversibly deactivated the platinum until thorough upstream gas scrubbing was engineered.
</details>

**Sources**

- [Contact Process](https://www.britannica.com/technology/contact-process) (Encyclopædia Britannica, free) — Explains Peregrine Phillips's 1831 patent, platinum catalysis, arsenic poisoning, and BASF's industrial scaling.
- [Sulfuric Acid — Production and Industrial Role](https://www.britannica.com/science/sulfuric-acid) (Encyclopædia Britannica, free) — Covers the transition from the lead-chamber process to contact catalysis and vanadium pentoxide.

---

<a id="vulcanized-rubber"></a>
### Vulcanized Rubber

![Vulcanized Rubber](../public/art/breakthroughs/vulcanized-rubber.webp)

**Era:** c. 1600 BCE – 1844 · **Places:** El Manatí (Veracruz) · Woburn · London · Amazon & Congo · **Length:** 206 words (~0.9 min)

**Unlock (proposed):** Weatherproof Seals (`weatherproof_seal`) — Hold a city's rhythm steady through a planned week away without dimming its lantern.  
**Spark:** Return to a project after a week away (`return_after_break`)

> **Hook:** Olmec artisans cured bouncy rubber balls with morning-glory vine juice 3,500 years before Charles Goodyear heated latex with sulfur on a Massachusetts stove.
>
> **Nugget:** Cross-linking floppy latex chains with sulfur made weatherproof belts, gaskets, and tires possible—and set off violent wild-rubber booms across the Amazon and King Leopold's Congo Free State.

Raw tree latex makes a fickle material: it turns brittle in frost and melts into reeking glue in summer heat. Around 1600 BCE along Mexico’s Gulf Coast, Olmec craftspeople solved the problem first. As MIT researchers Dorothy Hosler, Sandra Burkett, and Michael Tarkanian demonstrated in 1999, Mesoamerican makers mixed latex from native Castilla elastica trees with juice from white morning-glory vines (Ipomoea alba), varying the ratio to cross-link bouncy ritual balls, tough sandal soles, and waterproof bindings.

Nineteenth-century European and American factories knew only raw rubber until Charles Goodyear, bankrupt and obsessed in Woburn, Massachusetts, heated rubber mixed with sulfur on a hot stove in 1839 and found it charred like supple leather without melting. Examining Goodyear’s samples in London, Thomas Hancock deduced sulfur’s role and secured a British vulcanization patent in 1843, months before Goodyear’s U.S. patent of 1844. Sulfur bridges locked polymer chains into an elastic net fit for steam gaskets, machine drive belts, hoses, and pneumatic tires.

That industrial hunger brought catastrophe to tropical forests. Before Asian plantations took over, wild-rubber booms trapped Indigenous Amazonian communities in debt slavery and drove atrocious forced-labor quotas and mutilations in King Leopold II’s Congo Free State, while rubber-factory workers breathed toxic benzene and carbon disulfide solvents.

**Harms and people left out:** Surging demand for vulcanized rubber fueled enslaved labor in the Amazon boom and mass atrocities under King Leopold II in the Congo Free State, alongside toxic solvent exposure inside rubber factories.

<details>
<summary><strong>Next-morning check:</strong> How did ancient Olmec makers cure Castilla elastica latex into durable, bouncy rubber more than 3,500 years before Goodyear?</summary>

- **A.** By mixing the latex with juice from white morning-glory vines (Ipomoea alba). *(correct)*
- **B.** By boiling the sap with volcanic sulfur from coastal mines.
- **C.** By freezing raw latex balls in mountain snow overnight.
- **D.** By smoking strips of bark over coal-tar fires.

Organic compounds in Ipomoea alba morning-glory juice cross-linked the latex polymers, letting Olmec, Maya, and Aztec makers tune elasticity by ratio.
</details>

**Sources**

- [MIT Researchers Unlock Secrets of Ancient Mesoamerican Rubber (Hosler, Burkett & Tarkanian, 1999)](https://news.mit.edu/1999/rubber-0714) (MIT News, free) — MIT report on the 1999 Science paper demonstrating Olmec Castilla elastica and Ipomoea alba curing.
- [Vulcanization](https://www.britannica.com/technology/vulcanization) (Encyclopædia Britannica, free) — Details Charles Goodyear's 1839 sulfur cure, Thomas Hancock's 1843 British patent, and polymer cross-linking.
- [Congo Free State](https://www.britannica.com/place/Congo-Free-State) (Encyclopædia Britannica, free) — Historical record of the forced wild-rubber regime under King Leopold II.

---

<a id="mauve"></a>
### Mauve & Coal-Tar Dyes

![Mauve & Coal-Tar Dyes](../public/art/breakthroughs/mauve.webp)

**Era:** 1856 · **Places:** London · Greenford Green · Rhine Valley · **Length:** 209 words (~0.9 min)

**Unlock (proposed):** Aniline Banners (`synthetic_banners`) — Unlock vibrant civic dye palettes for city banners, crests, and festival nights.  
**Spark:** Complete an exploratory or prototype task (`explore_task`)

> **Hook:** Trying to synthesize malaria medicine from dirty coal tar during Easter break, eighteen-year-old William Henry Perkin rinsed out a black sludge and found the vivid purple that launched the organic chemical industry.
>
> **Nugget:** Perkin's 1856 mauveine turned unwanted coal-tar waste from gas streetlamps into the first commercial synthetic dye—and sparked industrial research labs that went on to create aspirin and modern pharmaceuticals.

Victorian coal-gas streetlamps left mountains of smelly black coal tar that factories struggled to dump. During Easter vacation in 1856, eighteen-year-old chemistry student William Henry Perkin tried in his attic lab in London to synthesize quinine, the scarce tree-bark malaria drug, by oxidizing coal-tar aniline with potassium dichromate. The reaction failed completely, leaving a dark tarry sludge at the bottom of the flask. When Perkin washed the mess with alcohol, the rinse glowed a brilliant, colorfast purple on silk.

Against his mentor August Wilhelm von Hofmann’s advice, Perkin patented aniline purple (soon called mauve or mauveine), left college, and built a factory with his father and brother at Greenford Green near London. To scale up, he had to invent industrial equipment for nitrating benzene safely in cast-iron vessels. When Empress Eugénie and Queen Victoria wore mauve, synthetic colors exploded across Europe, prompting German firms along the Rhine to hire teams of research chemists who synthesized alizarin, indigo, and eventually aspirin and sulfa drugs.

Bright cloth hid grim costs. Dye works dumped toxic aniline and arsenic liquors into rivers, exposed laborers to aromatic amines later linked to bladder cancer, and synthetic alizarin and indigo wiped out the livelihoods of French madder farmers and hundreds of thousands of Indian indigo cultivators.

**Harms and people left out:** Aniline and arsenic dye effluents poisoned rivers, factory workers developed high rates of occupational bladder cancer from aromatic amines, and synthetic dyes collapsed traditional madder and Indian indigo farming.

<details>
<summary><strong>Next-morning check:</strong> What was eighteen-year-old William Henry Perkin originally trying to synthesize when he stumbled onto mauve in 1856?</summary>

- **A.** Quinine, the antimalarial medicine extracted from cinchona tree bark. *(correct)*
- **B.** A synthetic substitute for scarce Tyrian purple snail dye.
- **C.** Waterproof insulation to replace gutta-percha on telegraph cables.
- **D.** Concentrated sulfuric acid from coal-gas waste.

Perkin was attempting to make artificial quinine from coal-tar aniline when alcohol washing revealed mauveine inside the black reaction residue.
</details>

**Sources**

- [William Henry Perkin](https://www.sciencehistory.org/education/scientific-biographies/william-henry-perkin/) (Science History Institute, free) — Detailed biography of the Easter 1856 quinine attempt, Greenford Green factory, and the birth of the synthetic dye industry.
- [Sir William Henry Perkin](https://www.britannica.com/biography/William-Henry-Perkin) (Encyclopædia Britannica, free) — Documents mauveine, Hofmann's mentorship, and the rise of synthetic organic chemistry.

---

<a id="bessemer-steel"></a>
### The Bessemer Converter

![The Bessemer Converter](../public/art/breakthroughs/bessemer-steel.webp)

**Era:** 1856 – 1860s · **Places:** Sheffield · Eddyville (Kentucky) · Forest of Dean · **Length:** 211 words (~1.0 min)

**Unlock (proposed):** Steel Girders (`steel_girders`) — Speed up civic district construction in finished cities by one step when funded on a judged day.  
**Spark:** Advance a city past a major milestone (`city_milestone`)

> **Hook:** Blasting cold air through molten pig iron burned out excess carbon in twenty minutes using the iron's own chemistry as fuel—turning steel from a watchmaker's luxury into railway rails and bridges.
>
> **Nugget:** Henry Bessemer's first commercial converters produced brittle, useless metal until metallurgist Robert Mushet added spiegeleisen—a manganese-carbon iron alloy—to strip oxygen and dial the carbon back in.

Before 1856, steel was painstakingly cooked in small clay crucibles or puddling furnaces, costing far too much for rails, ships, or bridges. Seeking stronger metal for artillery, English inventor Henry Bessemer unveiled a tilting, pear-shaped vessel in 1856 that blew compressed air straight up through molten pig iron. Oxygen burned away silicon and excess carbon so violently that the reaction heated the liquid bath hotter without a single lump of extra fuel, turning tons of iron into steel in roughly twenty minutes. In Kentucky, ironmaster William Kelly had independently tested the same air-boiling principle years earlier, later winning U.S. priority before both patent pools merged.

Bessemer’s early licensees nearly ruined him: blowing air through ordinary British phosphorus-rich ore left brittle, oxygen-contaminated metal. Metallurgist Robert Forester Mushet saved the process by letting the blow burn almost all the carbon away, then pouring in a measured charge of spiegeleisen—a manganese-rich iron alloy that scavenged trapped oxygen and restored exact carbon content. Two decades later, Sidney Gilchrist Thomas and Percy Gilchrist added basic limestone linings so phosphorus-rich European ores worked too.

Steel prices collapsed by over eighty percent, raising skyscrapers and ocean liners—while exposing steelworkers to molten blowouts, blistering heat, and lung-scarring silica dust, and supplying cheap rails and rifled artillery for colonial armies.

**Harms and people left out:** Converter floors exposed steelworkers to lethal molten blowouts, burns, and silicosis from refractory linings, while cheap mass steel accelerated industrial weaponry and colonial railway expansion.

<details>
<summary><strong>Next-morning check:</strong> Why did blowing cold air through molten pig iron inside a Bessemer converter make the metal hotter instead of freezing it?</summary>

- **A.** Oxygen in the air rapidly oxidized silicon and carbon inside the iron, releasing intense chemical heat. *(correct)*
- **B.** Friction from the iron tuyere nozzles superheated the air before entry.
- **C.** A hidden ring of coke jets burned continuously inside the molten bath.
- **D.** Spiegeleisen boiled on contact with cold air.

Exothermic oxidation of silicon and carbon dissolved in molten pig iron generated enough heat to keep the bath liquid without external fuel.
</details>

**Sources**

- [Bessemer Process](https://www.britannica.com/technology/Bessemer-process) (Encyclopædia Britannica, free) — Covers Henry Bessemer (1856), William Kelly, Robert Mushet's spiegeleisen fix, and the Thomas-Gilchrist basic lining.
- [Sir Henry Bessemer](https://www.britannica.com/biography/Henry-Bessemer) (Encyclopædia Britannica, free) — Biographical overview of Bessemer's Sheffield steelworks and cost collapse of structural steel.

---

<a id="superphosphate"></a>
### Superphosphate Fertilizer

![Superphosphate Fertilizer](../public/art/breakthroughs/superphosphate.webp)

**Era:** 1840 – 1843 · **Places:** Giessen · Rothamsted · Deptford · Banaba & Nauru · **Length:** 203 words (~0.9 min)

**Unlock (proposed):** Rothamsted Trials (`field_trials`) — Compare two past weeks side by side in the Chronicle to see which decrees and verdicts held up best.  
**Spark:** Write a Chronicle entry when closing the day (`chronicle_note`)

> **Hook:** Dissolving crushed bones and phosphate rock in sulfuric acid unlocked plant-ready phosphorus—creating the first synthetic fertilizer factory and the world's oldest agricultural experiment station.
>
> **Nugget:** John Bennet Lawes's 1842 superphosphate process fed booming harvests—and drove twentieth-century colonial strip-mining that scraped away up to 80 percent of the Pacific islands of Banaba and Nauru.

Growing European cities hauled food off the land faster than manure could return soil nutrients. In 1840, German chemist Justus von Liebig published Organic Chemistry in its Application to Agriculture and Physiology, dismantling the belief that crops ate decaying humus and arguing that plants draw inorganic minerals, above all nitrogen, phosphorus, and potassium, from the soil. Yet crushed mineral phosphate rock barely dissolved in rainwater, leaving crops hungry.

At his Hertfordshire estate of Rothamsted, young landowner John Bennet Lawes found the chemical key: treat ground bones and mineral phosphate with sulfuric acid to convert insoluble calcium phosphate into water-soluble superphosphate that roots absorb immediately. Lawes patented the process in 1842, opened the first commercial artificial fertilizer factory at Deptford in London, and teamed with chemist Joseph Henry Gilbert in 1843 to launch Rothamsted’s long-term field trials, some plots of which have been measured continuously ever since.

Industrial fertilizer reshaped global food supply and scarred distant islands. Once bone supplies ran short, imperial mining syndicates turned to Pacific coral islands capped with ancient seabird guano phosphate. Strip-mining excavated roughly 80 percent of Banaba and Nauru into barren limestone pinnacles, displacing Indigenous Banabans from their homeland, while fertilizer runoff today feeds oxygen-starved coastal dead zones.

**Harms and people left out:** Global phosphate demand led colonial syndicates to strip-mine roughly 80% of Banaba and Nauru, forcibly displacing Indigenous Banabans, while excess phosphate runoff fuels algal blooms and aquatic dead zones.

<details>
<summary><strong>Next-morning check:</strong> What chemical step did John Bennet Lawes patent in 1842 to make mineral phosphate usable by crops?</summary>

- **A.** Treating crushed bones and phosphate rock with sulfuric acid to produce water-soluble superphosphate. *(correct)*
- **B.** Roasting phosphate ore with coke inside a blast furnace.
- **C.** Dissolving seabird guano in liquid ammonia under high pressure.
- **D.** Blending limestone dust with wood ash from soap boilers.

Sulfuric acid converted insoluble mineral phosphate into soluble monocalcium phosphate (superphosphate), which plant roots could readily absorb.
</details>

**Sources**

- [Sir John Bennet Lawes](https://www.britannica.com/biography/Sir-John-Bennet-Lawes-1st-Baronet) (Encyclopædia Britannica, free) — Documents Lawes's 1842 superphosphate patent, Deptford factory, and Rothamsted Experimental Station with Joseph Gilbert.
- [Justus, Freiherr von Liebig](https://www.sciencehistory.org/education/scientific-biographies/justus-von-liebig/) (Science History Institute, free) — Covers Liebig's 1840 mineral theory of plant nutrition and the founding of agricultural chemistry.
- [Nauru — History of Phosphate Mining](https://www.britannica.com/place/Nauru) (Encyclopædia Britannica, free) — Records the 20th-century strip-mining of Pacific island phosphate and its ecological and social legacy.

---

<a id="age-5-stars"></a>
## Age 5 · Age of Stars (About 1860 to 1945)

The periodic table turned chemistry into a predictive map, while electrolytic brine, high-pressure ammonia, molten-cryolite aluminum, continuous towers, and deep-tank fermentation reshaped food, materials, and medicine.

Era theme: [`public/audio/breakthroughs/stars.mp3`](../public/audio/breakthroughs/stars.mp3)

| # | Breakthrough | Era | Unlock (`status`) | Spark |
| --- | --- | --- | --- | --- |
| 1 | [The Periodic Table](#periodic-table) | 1869 – 1925 | Blank Tiles (`missing_elements`, proposed) | Finish a multi-step campaign |
| 2 | [Bromine from Brine](#bromine-from-brine) | 1826 – 1891 | Blowing-Out Tower (`brine_recovery`, proposed) | Push unpushed commits across two repositories |
| 3 | [Ammonia from Air](#ammonia-from-air) | 1909 – 1913 | High-Pressure Synthesis (`high_pressure_vessel`, proposed) | Finish a planned upkeep order |
| 4 | [Aluminum by Electrolysis](#hall-heroult-aluminum) | 1886 | Light Alloy Hulls (`lightweight_hull`, proposed) | Discover an island in the Veiled Sea |
| 5 | [The Solvay Process](#solvay-soda) | 1861 – 1865 | Counter-Current Loop (`closed_tower`, proposed) | Finish a follow-up drafted from a Found a problem verdict |
| 6 | [Deep-Tank Penicillin](#deep-tank-penicillin) | 1928 – 1944 | Submerged Culture (`sterile_vat`, proposed) | Resolve a merge conflict or urgent repair |

<a id="periodic-table"></a>
### The Periodic Table

![The Periodic Table](../public/art/breakthroughs/periodic-table.webp)

**Era:** 1869 – 1925 · **Places:** St. Petersburg · Karlsruhe · Berlin · **Length:** 210 words (~1.0 min)

**Unlock (proposed):** Blank Tiles (`missing_elements`) — Highlight missing prerequisites inside a campaign before work gets stuck.  
**Spark:** Finish a multi-step campaign (`finish_campaign`)

> **Hook:** Dmitri Mendeleev left blank spaces in his 1869 chart and dared chemists to go find the missing elements—then predicted their exact weights, melting points, and oxides before anyone saw them.
>
> **Nugget:** When gallium, scandium, and germanium turned up between 1875 and 1886 matching Mendeleev's predicted properties almost to the decimal, chemistry transformed from a recipe book into a predictive science.

By the 1860s, chemists had isolated more than sixty elements with no shared map to connect them. After the 1860 Karlsruhe Congress standardized atomic weights, several researchers noticed repeating chemical families, including Alexandre-Émile Béguyer de Chancourtois in France, John Newlands in England, and Julius Lothar Meyer in Germany. In St. Petersburg in February 1869, while writing a textbook, Dmitri Mendeleev arranged the known elements by atomic weight and chemical valence into a single grid.

Mendeleev’s audacity separated his table from rivals. Where an element’s weight clashed with its family chemistry, he trusted the chemistry and swapped the order; where a spot sat empty, he left a blank and published detailed forecasts for three undiscovered elements: eka-aluminum, eka-boron, and eka-silicon. Between 1875 and 1886, Paul-Émile Lecoq de Boisbaudran, Lars Fredrik Nilson, and Clemens Winkler isolated gallium, scandium, and germanium, matching Mendeleev’s predicted densities and compounds with startling accuracy. In 1913, Henry Moseley’s X-ray spectra explained why: atomic number, not weight, governs the table.

Credit on the periodic frontier was fiercely uneven. Predecessors like Newlands were ridiculed for years, and women who hunted the final gaps (such as Ida Noddack, co-discoverer of rhenium in 1925 and the first chemist to propose nuclear fission in 1934, and Lise Meitner) faced persistent institutional exclusion.

**Harms and people left out:** Earlier pattern-finders like Newlands were dismissed by scientific societies, and women chemists who filled and interpreted the table, including Ida Noddack and Lise Meitner, faced entrenched barriers and overlooked credit.

<details>
<summary><strong>Next-morning check:</strong> What bold choice made Dmitri Mendeleev's 1869 periodic table win over skeptical chemists?</summary>

- **A.** He left blank spaces for undiscovered elements and accurately predicted their weights and chemical behavior in advance. *(correct)*
- **B.** He arranged the elements alphabetically by their Latin mineral names.
- **C.** He proved all sixty elements were made by transmuting lead and mercury.
- **D.** He removed gases and metals from the chart to keep only reactive salts.

The subsequent discoveries of gallium (1875), scandium (1879), and germanium (1886) matched Mendeleev's blank-tile predictions closely, confirming periodic law.
</details>

**Sources**

- [Julius Lothar Meyer and Dmitri Ivanovich Mendeleev](https://www.sciencehistory.org/education/scientific-biographies/julius-lothar-meyer-and-dmitri-ivanovich-mendeleev/) (Science History Institute, free) — Compares Meyer and Mendeleev's 1860s periodic systems and the predictions of gallium, scandium, and germanium.
- [Development of the Periodic Table](https://www.rsc.org/periodic-table/history/about) (Royal Society of Chemistry, free) — Chronology from Chancourtois and Newlands to Mendeleev and Henry Moseley.
- [Ida Noddack](https://www.britannica.com/biography/Ida-Noddack) (Encyclopædia Britannica, free) — Covers the 1925 discovery of rhenium (element 75) and Noddack's 1934 nuclear-fission proposal.

---

<a id="bromine-from-brine"></a>
### Bromine from Brine

![Bromine from Brine](../public/art/breakthroughs/bromine-from-brine.webp)

**Era:** 1826 – 1891 · **Places:** Montpellier · Canton (Ohio) · Midland (Michigan) · **Length:** 206 words (~0.9 min)

**Unlock (proposed):** Blowing-Out Tower (`brine_recovery`) — Salvage small maintenance gold on commits even past a city's daily taper limit.  
**Spark:** Push unpushed commits across two repositories (`push_commits`)

> **Hook:** Instead of burning mountains of timber to boil ancient Michigan salt water dry, Herbert Henry Dow zapped raw brine with electricity and blew pure bromine straight out with a stream of air.
>
> **Nugget:** Dow's 1891 electrolytic blowing-out tower in Midland broke a European bromine cartel—and turned subterranean prehistoric seas beneath Michigan into a template for continuous electrochemical manufacturing.

French chemist Antoine-Jérôme Balard first isolated dark-red liquid bromine from Mediterranean salt-marsh bitterns in 1826. By the 1880s, photography plates and sedative medicines demanded bromine, yet producers still boiled oceans of salt brine down with wood scraps before chemically distilling the leftover liquor. Analyzing Ohio and Michigan salt wells for his 1888 college thesis in Cleveland, twenty-two-year-old Herbert Henry Dow saw a cheaper path hidden inside the prehistoric inland sea trapped beneath Midland, Michigan.

After a first chemical blowing-out plant failed in Canton, Ohio in 1889, Dow moved to Midland, rented an old flour mill, and wired up a secondhand generator. On January 4, 1891, he freed bromine directly from cold raw brine with electric current, dripped the oxidized brine over wooden packing, and blew an air stream through to sweep the bromine vapor into an iron absorber, skipping fuel-hungry evaporation completely. His low-cost continuous process later withstood and broke the German Bromkonvention cartel’s predatory price war, anchoring modern American electrochemistry.

Continuous brine chemistry carried heavy environmental shadows. Early chlor-alkali and brine-chemical plants discharged salty and chlorinated wastes into local rivers, and in the 1920s booming demand for ethylene dibromide (a bromine scavenger paired with tetraethyl lead in leaded gasoline) helped spread neurotoxic lead pollution worldwide.

**Harms and people left out:** Early brine and organochlorine plants fouled river systems with industrial discharges, and twentieth-century bromine demand soared to supply ethylene dibromide for leaded gasoline, contributing to global lead poisoning.

<details>
<summary><strong>Next-morning check:</strong> What costly step did Herbert Henry Dow eliminate with his 1891 electrolytic blowing-out process in Midland?</summary>

- **A.** Boiling down vast volumes of salt brine with wood or coal fuel before extracting bromine. *(correct)*
- **B.** Pumping underground brine up to the surface from deep wells.
- **C.** Using electricity to separate elements from salt solutions.
- **D.** Shipping finished bromides in glass bottles by rail.

By oxidizing bromide ions electrically in cold raw brine and stripping the vapor with an air stream, Dow avoided fuel-intensive evaporation.
</details>

**Sources**

- [Electrolytic Production of Bromine](https://www.acs.org/education/whatischemistry/landmarks/bromineproduction.html) (American Chemical Society National Historic Chemical Landmarks, free) — Official ACS landmark history of Herbert Henry Dow's Canton trials and January 4, 1891 Midland breakthrough.
- [Herbert Henry Dow](https://www.sciencehistory.org/education/scientific-biographies/herbert-henry-dow/) (Science History Institute, free) — Biographical profile covering the blowing-out process, electrolytic cells, and the Bromkonvention price war.

---

<a id="ammonia-from-air"></a>
### Ammonia from Air

![Ammonia from Air](../public/art/breakthroughs/ammonia-from-air.webp)

**Era:** 1909 – 1913 · **Places:** Karlsruhe · Oppau (Ludwigshafen) · **Length:** 231 words (~1.1 min)

**Unlock (proposed):** High-Pressure Synthesis (`high_pressure_vessel`) — Convert a quiet maintenance day into double breakthrough progress when paired with a held-up verdict.  
**Spark:** Finish a planned upkeep order (`planned_errand`)

> **Hook:** Fritz Haber and Carl Bosch learned how to crack stubborn nitrogen from the sky into ammonia at 200 atmospheres—feeding roughly half of humanity today while also arming modern war.
>
> **Nugget:** Ordinary steel shattered under hot high-pressure hydrogen, so Carl Bosch invented double-walled reactors lined with soft iron and pinholed outer shells to let escaping hydrogen vent safely.

Nearly four-fifths of the air we breathe is nitrogen, locked in one of chemistry’s toughest triple bonds so plants cannot touch it. By 1900, farmers relied on finite Chilean nitrate mines and feared coming global famine. In 1909 in Karlsruhe, chemist Fritz Haber squeezed nitrogen and hydrogen gas to 200 atmospheres at roughly 500 °C over a rare osmium catalyst, dripping liquid ammonia out of thin air.

Turning a tabletop tube into a factory fell to chemical engineer Carl Bosch and catalyst hunter Alwin Mittasch at BASF. Mittasch ran thousands of trials to replace rare osmium with a cheap promoted iron catalyst; Bosch watched high-pressure hydrogen silently embrittle and burst thick steel cylinders until he engineered a double-walled converter—a soft-iron inner liner sealed inside a perforated heavy steel jacket that let stray hydrogen bleed off harmlessly. In 1913, the Oppau plant began making synthetic ammonia at industrial scale. Today, Haber-Bosch fertilizer underpins the protein in roughly half the world’s population.

No breakthrough shows a sharper double edge. Synthetic nitrates supplied Germany’s World War I explosives after British blockades cut off Chile, prolonging the war; Haber directed poison-gas warfare at Ypres while his wife, chemist Clara Immerwahr, protested and died by suicide in 1915. In 1921, an ammonium-nitrate silo blast devastated Oppau, and modern ammonia plants account for roughly one to two percent of global energy use and vast nitrogen river runoff.

**Harms and people left out:** Haber-Bosch nitrates supplied WWI explosives, Fritz Haber led poison-gas warfare (preceding chemist Clara Immerwahr's 1915 suicide), a 1921 Oppau fertilizer blast killed hundreds, and synthetic nitrogen drives major carbon emissions and coastal dead zones.

<details>
<summary><strong>Next-morning check:</strong> How did Carl Bosch stop hot, high-pressure hydrogen from embrittling and bursting steel ammonia reactors?</summary>

- **A.** He built double-walled vessels with a soft-iron liner inside a strong, perforated outer steel shell that vented diffusing hydrogen safely. *(correct)*
- **B.** He ran the reaction below freezing so hydrogen stayed liquid.
- **C.** He cast the reactors from solid glass instead of iron.
- **D.** He replaced hydrogen gas with liquid river water.

Hot pressurized hydrogen leached carbon out of load-bearing steel; Bosch's double-walled design separated chemical contact from structural strength.
</details>

**Sources**

- [Fritz Haber](https://www.sciencehistory.org/education/scientific-biographies/fritz-haber/) (Science History Institute, free) — Covers the 1909 ammonia synthesis, Bosch's industrial scaling, WWI chemical warfare, and Clara Immerwahr.
- [Fritz Haber — Nobel Prize in Chemistry 1918](https://www.nobelprize.org/prizes/chemistry/1918/haber/biographical/) (NobelPrize.org, free) — Official Nobel biography and technical context for atmospheric nitrogen fixation.
- [Carl Bosch — Nobel Prize in Chemistry 1931](https://www.nobelprize.org/prizes/chemistry/1931/bosch/biographical/) (NobelPrize.org, free) — Details Bosch's high-pressure chemical engineering at BASF Oppau.

---

<a id="hall-heroult-aluminum"></a>
### Aluminum by Electrolysis

![Aluminum by Electrolysis](../public/art/breakthroughs/hall-heroult-aluminum.webp)

**Era:** 1886 · **Places:** Oberlin (Ohio) · Froges (France) · **Length:** 211 words (~1.0 min)

**Unlock (proposed):** Light Alloy Hulls (`lightweight_hull`) — Trim repeat Veiled Sea voyages by one city-day per island.  
**Spark:** Discover an island in the Veiled Sea (`landfall`)

> **Hook:** Aluminum was pricier than silver until two twenty-two-year-olds on opposite sides of the Atlantic independently dissolved its ore in molten cryolite in the same month of 1886.
>
> **Nugget:** Working in a woodshed behind their Oberlin home, Charles Martin Hall and his chemist sister Julia Brainerd Hall cracked aluminum electrolysis—though Julia's lab partnership was left off the patent.

Aluminum is the most abundant metal in Earth’s crust, yet in 1884 it was still so hard to pry away from oxygen that engineers topped the Washington Monument with a six-pound aluminum pyramid prized like silver. Pure aluminum oxide melts above 2,000 °C—too hot for ordinary crucibles—and trying to electrolyze it in water yields only hydrogen gas.

In February 1886, two twenty-two-year-old chemists who had never met cracked the puzzle within weeks of each other: Charles Martin Hall in a woodshed behind his family home in Oberlin, Ohio, and Paul Héroult in Froges, France. Both dissolved alumina inside molten cryolite, a sodium-aluminum fluoride mineral that melted below 1,000 °C, and ran strong direct current through carbon electrodes so bright beads of liquid aluminum pooled cleanly at the bottom. Alongside Charles throughout the Oberlin trials stood his older sister, Oberlin-trained chemist Julia Brainerd Hall, who managed experiments, maintained dated laboratory records, and helped defend his priority in court. Within a generation, aluminum’s price plunged more than ninety-nine percent, making lightweight aircraft, power cables, and food foil possible.

Abundant aluminum left heavy costs. Julia Hall’s laboratory contribution went uncredited on patents and company boards; refining bauxite generates vast lakes of caustic red mud; and smelters consume huge hydroelectric grids while venting fluoride emissions.

**Harms and people left out:** Julia Brainerd Hall's vital chemistry partnership was left off patents and executive credit, while bauxite refining produces caustic red-mud waste ponds and smelters demand huge power grids and release fluoride emissions.

<details>
<summary><strong>Next-morning check:</strong> Why did Charles Martin Hall and Paul Héroult dissolve aluminum oxide in molten cryolite in 1886?</summary>

- **A.** Molten cryolite acted as a solvent that let alumina be electrolyzed below 1,000 °C without water. *(correct)*
- **B.** Cryolite burned like coal to heat the furnace above 2,500 °C.
- **C.** Cryolite chemically bleached dark iron stains out of raw clay.
- **D.** Cryolite prevented electricity from passing through carbon electrodes.

Dissolving alumina in molten cryolite bypassed both alumina's 2,000 °C melting point and the side-reactions of aqueous electrolysis.
</details>

**Sources**

- [Production of Aluminum: The Hall–Héroult Process](https://www.acs.org/education/whatischemistry/landmarks/aluminumprocess.html) (American Chemical Society National Historic Chemical Landmarks, free) — Official ACS landmark detailing February 1886 Oberlin trials, Julia Brainerd Hall's records, and Paul Héroult.
- [Hall–Héroult Process](https://www.britannica.com/technology/Hall-Heroult-process) (Encyclopædia Britannica, free) — Explains molten cryolite electrolysis, carbon anodes, and the collapse in aluminum prices.

---

<a id="solvay-soda"></a>
### The Solvay Process

![The Solvay Process](../public/art/breakthroughs/solvay-soda.webp)

**Era:** 1861 – 1865 · **Places:** Couillet (Belgium) · Syracuse (Onondaga Lake) · **Length:** 222 words (~1.0 min)

**Unlock (proposed):** Counter-Current Loop (`closed_tower`) — Recycle an unused follow-up draft into a crisp morning suggestion without rewriting its finish line.  
**Spark:** Finish a follow-up drafted from a Found a problem verdict (`finish_followup`)

> **Hook:** Ernest Solvay turned a known textbook reaction into a towering continuous column that recycled its own ammonia and swept the smoky Leblanc acid furnaces off the map.
>
> **Nugget:** Solvay's 1863 counter-current carbonating tower pioneered continuous chemical engineering—yet traded acid air pollution for lakes of waste calcium chloride slurry, as at New York's Onondaga Lake.

Chemists had known since 1811 that bubbling carbon dioxide through salt brine saturated with ammonia precipitated baking soda, which heated cleanly into soda ash without a whiff of Leblanc’s hydrochloric acid clouds. Every early factory tried it and went bankrupt because expensive ammonia leaked away faster than soda sold. Between 1861 and 1863 in Belgium, twenty-something gasworks apprentice Ernest Solvay and his brother Alfred focused on apparatus rather than new equations.

Their centerpiece was a tall vertical carbonating tower fitted with internal perforated shelves. Ammoniated brine flowed steadily downward while carbon dioxide gas from lime kilns bubbled upward against it, a counter-current flow that ran continuously day and night. Downstream, lime recovered almost every drop of costly ammonia to loop back into the tower. Opening their first commercial plant at Couillet in 1865, Solvay & Cie cut costs so sharply that the dirty Leblanc works vanished within decades, establishing continuous unit operations and closed reagent loops as hallmarks of modern chemical engineering.

Solving one pollution crisis created another. For every ton of soda ash, the Solvay loop left behind roughly a ton of calcium chloride brine waste. In upstate New York, a century of Solvay slurry beds and companion chlor-alkali mercury discharges turned Onondaga Lake, sacred to the Onondaga Nation, into one of the most heavily polluted lakes in the United States.

**Harms and people left out:** Although Solvay eliminated Leblanc's hydrochloric acid clouds, it generated huge volumes of calcium chloride waste beds that, alongside later chlor-alkali discharges, severely polluted waterways such as Onondaga Lake on Onondaga Nation ancestral lands.

<details>
<summary><strong>Next-morning check:</strong> Why did Ernest Solvay succeed with the ammonia-soda reaction after earlier factories had failed?</summary>

- **A.** His continuous counter-current carbonating tower and lime recovery loop prevented expensive ammonia from escaping. *(correct)*
- **B.** He discovered how to make soda ash without using salt brine or limestone.
- **C.** He replaced carbon dioxide with electric current from hydroelectric dams.
- **D.** He sold hydrochloric acid gas to British textile bleachers at a profit.

Solvay engineered sealed, continuous counter-current towers and efficient ammonia recycling so almost no costly ammonia was lost.
</details>

**Sources**

- [Solvay Process](https://www.britannica.com/technology/Solvay-process) (Encyclopædia Britannica, free) — Explains the counter-current carbonating tower, ammonia recovery loop, and 1865 Couillet plant.
- [Ernest Solvay](https://www.britannica.com/biography/Ernest-Solvay) (Encyclopædia Britannica, free) — Biographical context on Solvay & Cie and the eclipse of the Leblanc process.
- [Onondaga Lake Restoration — Onondaga Nation Perspective](https://www.onondaganation.org/land-rights/onondaga-lake/) (Onondaga Nation, free) — Historical record of Solvay soda waste beds, industrial contamination, and restoration on Onondaga ancestral waters.

---

<a id="deep-tank-penicillin"></a>
### Deep-Tank Penicillin

![Deep-Tank Penicillin](../public/art/breakthroughs/deep-tank-penicillin.webp)

**Era:** 1928 – 1944 · **Places:** London · Oxford · Peoria (Illinois) · Brooklyn · **Length:** 211 words (~1.0 min)

**Unlock (proposed):** Submerged Culture (`sterile_vat`) — Keep a city's radiant-realm streak protected while an active defense repair is underway.  
**Spark:** Resolve a merge conflict or urgent repair (`clear_conflict`)

> **Hook:** Discovering penicillin took a stray mold spore in London; making enough to save millions by D-Day took a moldy Peoria cantaloupe and chemical engineers who taught a surface mold to breathe underwater.
>
> **Nugget:** Margaret Hutchinson Rousseau—the first woman to earn a chemical engineering doctorate from MIT—helped design the sterile, aerated deep-tank fermenters that turned penicillin from a scarce drop into mass medicine.

Alexander Fleming noticed mold killing bacteria on a London petri dish in 1928, and Howard Florey, Ernst Chain, and biochemist Norman Heatley proved penicillin’s lifesaving power in Oxford in 1940, yet their first human patient died after they ran out of drug, even while recycling it from his urine. Penicillium grew only as a frail green skin on shallow liquid trays; wartime Britain could not manufacture it at scale.

In 1941, Florey and Heatley carried their mold to the USDA Northern Regional Research Laboratory in Peoria, Illinois. There, researchers fed the mold corn-steep liquor, a Midwestern wet-milling byproduct, and lab assistant Mary Hunt scoured local fruit stalls until a fuzzy cantaloupe yielded a strain producing vastly more antibiotic. Still, flasks could never supply an army. Chemical engineers including Margaret Hutchinson Rousseau—the first woman to earn a PhD in chemical engineering from MIT—alongside Pfizer’s Brooklyn fermentation team engineered sterile, stirred, ten-thousand-gallon deep-tank vats pumped continuously with filtered air so the mold thrived submerged throughout the liquid. By June 1944, factories produced enough penicillin to treat Allied wounded across Normandy.

Credit stayed narrow: Fleming, Florey, and Chain shared the 1945 Nobel Prize, while Heatley, Hunt, and Rousseau received little public acclaim for decades, and widespread medical and agricultural overuse soon bred antibiotic-resistant bacteria.

**Harms and people left out:** Key bioprocess pioneers—including Norman Heatley, Mary Hunt, and Margaret Hutchinson Rousseau—were sidelined next to the Nobel laureates, and decades of antibiotic overuse in medicine and livestock drove dangerous antimicrobial resistance.

<details>
<summary><strong>Next-morning check:</strong> What major engineering change allowed factories to scale penicillin from shallow flasks to millions of doses by 1944?</summary>

- **A.** Sterile, agitated deep-tank fermenters pumped with filtered air so high-yield mold grew submerged in corn-steep broth. *(correct)*
- **B.** Synthesizing penicillin purely from coal tar without any living mold.
- **C.** Freezing Oxford petri dishes and grinding them into dry tablets.
- **D.** Growing Penicillium on bleached cotton sheets stretched in greenhouses.

Combining Peoria's high-yield cantaloupe strain and corn-steep liquor with aerated, sterile deep-tank fermentation multiplied output thousands of times.
</details>

**Sources**

- [Discovery and Development of Penicillin](https://www.acs.org/education/whatischemistry/landmarks/flemingpenicillin.html) (American Chemical Society International Historic Chemical Landmarks, free) — Documents Oxford's clinical trials, Norman Heatley, Peoria's cantaloupe strain, and corn-steep liquor.
- [Development of Deep-Tank Fermentation](https://www.acs.org/education/whatischemistry/landmarks/penicillin.html) (American Chemical Society National Historic Chemical Landmarks, free) — Details the chemical engineering scale-up of submerged aerobic fermentation at Pfizer's Brooklyn plant.
- [Penicillin — Peoria's Wartime Breakthrough](https://www.ars.usda.gov/midwest-area/peoria-il/national-center-for-agricultural-utilization-research/docs/penicillin-opening-the-era-of-antibiotics/) (USDA Agricultural Research Service, free) — Primary agency archive on Mary Hunt's cantaloupe isolate and NRRL submerged culture research.

---

<a id="age-6-legends"></a>
## Age 6 · Age of Legends (1945 to today)

Stereoregular and emission catalysts, silicon photolithography, desalination membranes, intercalation batteries, photovoltaics, and green closed-loop chemistry define the modern industrial frontier.

Era theme: [`public/audio/breakthroughs/legends.mp3`](../public/audio/breakthroughs/legends.mp3)

| # | Breakthrough | Era | Unlock (`status`) | Spark |
| --- | --- | --- | --- | --- |
| 1 | [Modern Catalysts](#modern-catalysts) | 1953 – 1973 | Selective Catalyst (`selective_catalyst`, proposed) | Finish tasks across three different callings in one week |
| 2 | [Computing & Silicon Fabrication](#silicon-computing) | 1947 – 1959 | Photolithography Mask (`cleanroom_mask`, proposed) | Finish a task built from a read-only scout report |
| 3 | [Green Chemistry & Closed-Loop Recycling](#closed-loop-recycling) | 1998 – 2016 | Closed-Loop Smelter (`secondary_smelt`, proposed) | Run a repo cleanup that removes verified dead code |
| 4 | [Reverse Osmosis Desalination](#reverse-osmosis) | 1959 – 1970s | Asymmetric Membrane (`asymmetric_membrane`, proposed) | Finish a morning report in under three minutes |
| 5 | [Lithium-Ion Batteries](#lithium-ion) | 1976 – 1991 | Intercalation Cell (`rocking_chair_cell`, proposed) | Complete a 25-minute Focus Sanctuary session |
| 6 | [Silicon Photovoltaics](#photovoltaics) | 1954 – present | Sunlit Horizon (`rear_passivation`, proposed) | Raise a wonder to a new age rank |

<a id="modern-catalysts"></a>
### Modern Catalysts

![Modern Catalysts](../public/art/breakthroughs/modern-catalysts.webp)

**Era:** 1953 – 1973 · **Places:** Mülheim · Milan · Newark (New Jersey) · **Length:** 179 words (~0.8 min)

**Unlock (proposed):** Selective Catalyst (`selective_catalyst`) — Choose which kind of real work counts as your Spark on any future breakthrough once per age.  
**Spark:** Finish tasks across three different callings in one week (`multi_calling`)

> **Hook:** Roughly ninety percent of modern chemical products touch a catalyst—from organometallic rings that zip ethylene into rigid plastic at room pressure to honeycombs that strip smog from car exhaust.
>
> **Nugget:** Karl Ziegler and Giulio Natta's stereoregular catalysts arranged plastic molecules with atomic order, while Carl Keith and John Mooney's three-way catalytic converter cut urban exhaust pollutants by over ninety percent.

Catalysts steer chemical reactions down fast, low-energy pathways without being consumed themselves. Before 1953, turning ethylene gas into polyethylene required crushing pressures above a thousand atmospheres and yielded a soft, tangled wax. In Mülheim, Germany, Karl Ziegler discovered that mixtures of titanium tetrachloride and aluminum alkyls stitched ethylene into long, straight chains at ordinary pressure and warmth, producing strong high-density polyethylene. Months later in Milan, Giulio Natta adapted Ziegler’s system to snap propylene molecules into repeating three-dimensional ranks—isotactic polypropylene—earning both men the 1963 Nobel Prize in Chemistry.

Catalysis also learned to clean up after industrial combustion. Prompted by the U.S. Clean Air Act of 1970, chemical engineers Carl Keith and John Mooney at Engelhard in New Jersey developed the three-way catalytic converter: a ceramic honeycomb thinly coated with platinum, palladium, and rhodium that simultaneously scrubs carbon monoxide, unburned hydrocarbons, and nitrogen oxides from tailpipes, cutting urban smog dramatically once leaded gasoline was phased out.

Precision catalysis left two opposing legacies: cleaner city air alongside a flood of cheap, non-biodegradable single-use plastics that now saturate oceans, soils, and living tissue.

**Harms and people left out:** Ziegler-Natta catalysts made disposable polyolefins so cheap that persistent single-use plastic waste and microplastics now pollute oceans, soils, and food webs worldwide.

<details>
<summary><strong>Next-morning check:</strong> What three major tailpipe pollutants does a three-way automotive catalytic converter reduce at the same time?</summary>

- **A.** Carbon monoxide, unburned hydrocarbons, and nitrogen oxides. *(correct)*
- **B.** Carbon dioxide, water vapor, and atmospheric nitrogen.
- **C.** Tetraethyl lead, sulfur trioxide, and chlorine gas.
- **D.** Methane, ozone, and ammonia.

Coated with platinum-group metals on a ceramic honeycomb, the three-way converter oxidizes carbon monoxide and hydrocarbons while reducing nitrogen oxides.
</details>

**Sources**

- [Karl Ziegler and Giulio Natta](https://www.sciencehistory.org/education/scientific-biographies/karl-ziegler-and-giulio-natta/) (Science History Institute, free) — Explains the 1953–1954 discovery of coordination catalysts for HDPE and stereoregular polypropylene.
- [The Nobel Prize in Chemistry 1963 — Karl Ziegler and Giulio Natta](https://www.nobelprize.org/prizes/chemistry/1963/summary/) (NobelPrize.org, free) — Official Nobel summary of high-polymer stereoregular catalysis.
- [John J. Mooney and Carl D. Keith — National Medal of Technology](https://nationalmedals.org/laureate/john-j-mooney/) (National Science and Technology Medals Foundation, free) — Documents the invention and Clean Air Act deployment of the three-way catalytic converter.

---

<a id="silicon-computing"></a>
### Computing & Silicon Fabrication

![Computing & Silicon Fabrication](../public/art/breakthroughs/silicon-computing.webp)

**Era:** 1947 – 1959 · **Places:** Murray Hill (New Jersey) · Dallas · Santa Clara Valley · **Length:** 190 words (~0.9 min)

**Unlock (proposed):** Photolithography Mask (`cleanroom_mask`) — Save reusable task-brief templates with your preferred acceptance checks per project stack.  
**Spark:** Finish a task built from a read-only scout report (`scout_then_build`)

> **Hook:** A modern microchip is a triumph of industrial chemistry before it is a machine: ultra-pure silicon crystals, light-sensitive polymers, and acid etches printing billions of switches at once.
>
> **Nugget:** The metal-oxide-semiconductor transistor invented by Mohamed Atalla and Dawon Kahng in 1959 became the most manufactured artifact in human history—yet early chip fabs left Silicon Valley with the highest concentration of Superfund groundwater sites in America.

Early electronic computers filled rooms with glowing, short-lived glass vacuum tubes. In December 1947 at Bell Labs in New Jersey, John Bardeen, Walter Brattain, and William Shockley built the first solid-state transistor from germanium, and by 1954 Morris Tanenbaum fabricated the first silicon junction transistor. Two breakthroughs turned that laboratory switch into mass manufacturing: photolithography—shining light through patterned masks onto photosensitive polymer resists to etch circuits—and the 1958–1959 integrated circuits of Jack Kilby at Texas Instruments and Robert Noyce at Fairchild Semiconductor, built on Jean Hoerni’s flat planar process.

Also at Bell Labs in 1959, Mohamed Atalla and Dawon Kahng demonstrated the metal-oxide-semiconductor field-effect transistor (MOSFET), using an atomic skin of grown silicon dioxide as an insulator. Because photolithography printed whole wafers of MOSFETs in a single chemical batch, switching cost collapsed by orders of magnitude, shrinking room-sized calculators into pocket instruments.

The industry’s spotless cleanrooms concealed a toxic footprint. Underground tanks of degreasing solvents like trichloroethylene leaked into aquifers beneath Santa Clara County, giving Silicon Valley more federal Superfund sites than any other U.S. county, while discarded electronics still send heavy-metal e-waste to informal recyclers across the Global South.

**Harms and people left out:** Leaking underground solvent tanks contaminated Silicon Valley drinking-water aquifers into a dense cluster of Superfund sites, while global electronic waste exposes informal recyclers to toxic lead, flame retardants, and acids.

<details>
<summary><strong>Next-morning check:</strong> What manufacturing method allowed semiconductor fabs to print entire wafers of integrated circuits in one batch rather than wiring transistors by hand?</summary>

- **A.** Photolithography, using patterned light, photosensitive resists, and chemical etching on silicon wafers. *(correct)*
- **B.** Piece-mold bronze casting around silicon rods.
- **C.** Electroplating copper wires onto sheets of gutta-percha.
- **D.** Hand-soldering glass vacuum tubes onto porcelain plates.

Photolithography paired with the planar oxide process let factories pattern and etch thousands to billions of transistors simultaneously across a single wafer.
</details>

**Sources**

- [Transistor and Integrated Circuit](https://www.britannica.com/technology/transistor) (Encyclopædia Britannica, free) — Covers Bell Labs (1947), silicon transistors, the Atalla–Kahng MOSFET (1959), and Kilby and Noyce's integrated circuits.
- [The Silicon Engine — Timeline of Semiconductor History](https://www.computerhistory.org/siliconengine/) (Computer History Museum, free) — Curated archival timeline covering photolithography, the planar process, and the MOSFET.
- [Superfund Sites in Reuse in California (including Silicon Valley)](https://www.epa.gov/superfund-redevelopment/superfund-sites-reuse-california) (U.S. Environmental Protection Agency (EPA), free) — Official federal documentation of semiconductor solvent groundwater contamination and remediation.

---

<a id="closed-loop-recycling"></a>
### Green Chemistry & Closed-Loop Recycling

![Green Chemistry & Closed-Loop Recycling](../public/art/breakthroughs/closed-loop-recycling.webp)

**Era:** 1998 – 2016 · **Places:** Washington, D.C. · Sakai (Japan) · Global · **Length:** 201 words (~0.9 min)

**Unlock (proposed):** Closed-Loop Smelter (`secondary_smelt`) — Reclaim half the gold spent on stored map decorations when redesigning a region.  
**Spark:** Run a repo cleanup that removes verified dead code (`repo_cleanup`)

> **Hook:** Remelting scrap aluminum uses roughly 5 percent of the energy of smelting new ore—while bacteria found outside a Japanese bottle-recycling plant revealed enzymes that unzip PET plastic back to pure monomers.
>
> **Nugget:** Paul Anastas and John Warner's 1998 Twelve Principles of Green Chemistry shifted industry from cleaning up spills afterward to designing waste out of molecules before synthesis begins.

For two centuries, chemical factories treated waste as an afterthought, scrubbing chimneys or hauling sludge only after rivers died. In 1998, chemists Paul Anastas and John Warner published the Twelve Principles of Green Chemistry, arguing that preventing waste, maximizing atom economy, replacing hazardous solvents, and designing materials to break down or loop cleanly must start at the drawing board.

Closed-loop material chemistry already works dramatically for metals: secondary remelting of scrap aluminum uses roughly 95 percent less electricity than primary Hall-Héroult smelting from bauxite, and hydrometallurgical circuits can recover lithium, cobalt, and nickel from spent batteries. Plastics proved far harder because mechanical shredding weakens polymer chains with every cycle. In 2016, a Japanese research team led by Shosuke Yoshida and Kohei Oda isolated the bacterium Ideonella sakaiensis from sediment outside a PET bottle-recycling plant in Sakai. Its enzymes, PETase and MHETase, chemically unzip tough polyester back into clean starting monomers that can be repolymerized into virgin-grade resin.

Real circular chemistry must also confront decades of misdirection. Chasing-arrow resin codes stamped on plastics encouraged consumers to believe every package was recycled while fewer than ten percent ever were, and wealthy countries exported mixed scrap to low-income communities exposed to toxic open burning.

**Harms and people left out:** Industry-backed resin-code campaigns fostered the illusion of universal plastic recycling while under 10% was recycled, and rich nations long shipped unsorted plastic scrap to informal workers in low-income countries.

<details>
<summary><strong>Next-morning check:</strong> Roughly how much energy does recycling scrap aluminum save compared with smelting primary aluminum from bauxite ore?</summary>

- **A.** Up to 95 percent less energy. *(correct)*
- **B.** Roughly 15 percent less energy.
- **C.** Almost none—remelting uses slightly more electricity than electrolysis.
- **D.** About 40 percent, only when mixed with molten cryolite.

Secondary aluminum remelting bypasses energy-intensive alumina refining and electrolysis, using roughly 5% of the energy required for primary production.
</details>

**Sources**

- [12 Principles of Green Chemistry](https://www.acs.org/greenchemistry/principles/12-principles-of-green-chemistry.html) (American Chemical Society (ACS Green Chemistry Institute), free) — Primary framework formulated by Paul Anastas and John Warner (1998).
- [A bacterium that degrades and assimilates poly(ethylene terephthalate) (Yoshida et al., 2016)](https://www.science.org/doi/10.1126/science.aad6359) (Science, paywalled/abstract) — Primary paper reporting Ideonella sakaiensis and its PETase/MHETase enzymes.
- [Basics of Green Chemistry](https://www.epa.gov/greenchemistry/basics-green-chemistry) (U.S. Environmental Protection Agency (EPA), free) — Public agency overview of green chemistry principles and pollution prevention.

---

<a id="reverse-osmosis"></a>
### Reverse Osmosis Desalination

![Reverse Osmosis Desalination](../public/art/breakthroughs/reverse-osmosis.webp)

**Era:** 1959 – 1970s · **Places:** Los Angeles (UCLA) · Coalinga · Minneapolis · **Length:** 208 words (~0.9 min)

**Unlock (proposed):** Asymmetric Membrane (`asymmetric_membrane`) — Filter noisy background chatter in the morning report so changes that affect a verdict rise first.  
**Spark:** Finish a morning report in under three minutes (`crisp_morning`)

> **Hook:** By casting a cellulose membrane with a microscopic dense skin over a sponge-like backing, two UCLA engineers turned salty brine into drinking water a hundred times faster than any film before it.
>
> **Nugget:** John Cadotte's thin-film composite polyamide membrane in the late 1970s pushed salt rejection past 99 percent, supplying fresh water today to hundreds of millions in arid coastal cities.

Boiling seawater in giant stills takes huge amounts of heat. Chemists knew in principle that pushing pressurized saltwater against a semipermeable membrane could force fresh water through while holding salt back, a process called reverse osmosis, yet early dense cellulose acetate films let water trickle through far too slowly to serve a town.

Between 1959 and 1960 at UCLA, Sidney Loeb and Srinivasa Sourirajan solved the flow bottleneck with materials chemistry. By pouring a cellulose acetate solution onto glass, letting its top surface briefly evaporate, and plunging it into ice water, they cast an asymmetric membrane: a paper-thin, nonporous skin that blocked salt resting directly on a thick, spongy substructure that offered almost no resistance to purified water. Water flow jumped a hundredfold, powering the first municipal reverse-osmosis plant in Coalinga, California in 1965. In the late 1970s, chemist John Cadotte went further, polymerizing an ultra-thin polyamide layer directly onto porous polysulfone, creating the thin-film composite membrane still used in nearly every modern desalination plant.

Turning ocean into tap water still carries marine and energy tradeoffs. Every gallon of freshwater leaves behind concentrated hypersaline brine laced with antiscalants that can suffocate seafloor habitats if poorly diffused, and high pumping pressures draw heavy electricity often supplied by fossil fuels.

**Harms and people left out:** Desalination plants discharge dense, hypersaline brine and chemical pretreatment residues that can stress seafloor ecosystems near outfalls, while high pumping pressures require substantial electric power.

<details>
<summary><strong>Next-morning check:</strong> Why did Loeb and Sourirajan's 1960 asymmetric membrane let purified water pass through roughly a hundred times faster than earlier films?</summary>

- **A.** It combined an ultra-thin salt-blocking surface skin with a thick, porous backing layer that offered low resistance to flow. *(correct)*
- **B.** It heated seawater above boiling inside miniature titanium tubes.
- **C.** It pulled salt ions sideways using permanent magnets.
- **D.** It replaced polymer membranes with perforated bronze screens.

Making only the active rejecting skin ultrathin—while keeping mechanical strength in a porous support—cut flow resistance dramatically without leaking salt.
</details>

**Sources**

- [Reverse Osmosis](https://www.britannica.com/science/reverse-osmosis) (Encyclopædia Britannica, free) — Explains osmotic pressure, asymmetric cellulose acetate membranes, and industrial desalination.
- [History of Reverse Osmosis Membranes (Loeb–Sourirajan and Cadotte)](https://www.nae.edu/7411/TheBridge) (National Academy of Engineering — The Bridge, free) — Engineering history of UCLA's 1959–1960 asymmetric membrane and Cadotte's FT-30 thin-film composite.
- [Desalination — Environmental Considerations](https://www.britannica.com/technology/desalination) (Encyclopædia Britannica, free) — Overview of seawater reverse osmosis, energy recovery, and hypersaline brine management.

---

<a id="lithium-ion"></a>
### Lithium-Ion Batteries

![Lithium-Ion Batteries](../public/art/breakthroughs/lithium-ion.webp)

**Era:** 1976 – 1991 · **Places:** Linden (New Jersey) · Oxford · Tokyo · **Length:** 225 words (~1.0 min)

**Unlock (proposed):** Intercalation Cell (`rocking_chair_cell`) — Bank up to one day of Focus Sanctuary charge to keep a fading city lit at dusk.  
**Spark:** Complete a 25-minute Focus Sanctuary session (`focus_session`)

> **Hook:** Instead of dissolving and rebuilding electrodes like older batteries, lithium-ion cells shuttle tiny lithium ions gently back and forth between layered crystal hotels.
>
> **Nugget:** It took three breakthroughs on three continents (Whittingham's intercalation cathode, Goodenough's high-voltage oxide, and Yoshino's metal-free carbon anode) before Sony shipped a safe commercial cell in 1991.

Earlier rechargeable batteries relied on heavy lead plates or chemical reactions that gradually chewed electrodes apart. During the 1970s oil shock, British chemist M. Stanley Whittingham at Exxon tested lithium, the lightest metal, inside a layered titanium disulfide cathode that welcomed lithium ions between its atomic sheets like guests checking into a hotel. The cell packed remarkable energy, yet its pure metallic lithium anode grew needle-like dendrites that short-circuited and caught fire.

In 1980 at Oxford, John B. Goodenough doubled the cell’s voltage to four volts by switching the cathode to layered lithium cobalt oxide. Five years later in Japan, Akira Yoshino removed hazardous metallic lithium from the anode entirely, replacing it with petroleum-coke carbon that safely hosted lithium ions as they rocked back and forth during charging and discharging. Sony commercialized the rocking-chair battery in 1991, and all three shared the 2019 Nobel Prize in Chemistry as the cells came to power pocket computers, electric vehicles, and grid-scale wind and solar storage.

Clean electric energy rests on gritty supply chains. More than half the world’s cobalt comes from the Democratic Republic of the Congo, where informal artisanal mines have been linked to child labor and fatal collapses, while pumping lithium brine in arid Andean salt flats strains fragile Indigenous water supplies. Those costs are now pushing battery makers toward cobalt-free iron-phosphate cells and recycling.

**Harms and people left out:** Artisanal cobalt mining in the Democratic Republic of the Congo has been tied to child labor and severe occupational hazards, while Andean salt-flat brine pumping stresses arid ecosystems and Indigenous water rights.

<details>
<summary><strong>Next-morning check:</strong> What change by Akira Yoshino in 1985 made rechargeable lithium-ion batteries safe enough for everyday commercial use?</summary>

- **A.** He replaced reactive metallic lithium in the anode with a carbon host material so ions shuttled safely without growing short-circuiting needles. *(correct)*
- **B.** He substituted liquid saltwater for organic electrolyte.
- **C.** He sealed the battery inside a thick lead-lined steel shell.
- **D.** He eliminated the cathode entirely in favor of pure sulfur.

Metallic lithium anodes grew dendrites that caused fires; intercalating lithium ions into a carbonaceous anode enabled safe commercial cells.
</details>

**Sources**

- [The Nobel Prize in Chemistry 2019 — Lithium-Ion Batteries (Popular Information)](https://www.nobelprize.org/prizes/chemistry/2019/popular-information/) (NobelPrize.org, free) — Clear narrative of Whittingham (1976), Goodenough (1980), Yoshino (1985), and Sony's 1991 commercialization.
- [Lithium-Ion Battery](https://www.britannica.com/technology/lithium-ion-battery) (Encyclopædia Britannica, free) — Explains intercalation electrochemistry, cobalt-free LFP alternatives, and supply-chain challenges.

---

<a id="photovoltaics"></a>
### Silicon Photovoltaics

![Silicon Photovoltaics](../public/art/breakthroughs/photovoltaics.webp)

**Era:** 1954 – present · **Places:** Murray Hill (New Jersey) · Sydney (UNSW) · Global · **Length:** 222 words (~1.0 min)

**Unlock (proposed):** Sunlit Horizon (`rear_passivation`) — Bathe finished wonders in a golden-hour gleam that adds a small daily tribute bonus.  
**Spark:** Raise a wonder to a new age rank (`raise_wonder`)

> **Hook:** A silicon solar cell cost hundreds of dollars per watt when Bell Labs spun a toy Ferris wheel with sunlight in 1954; industrial chemistry and Martin Green's rear-mirror PERC architecture drove costs down more than ninety-nine percent.
>
> **Nugget:** Invented in 1983 at the University of New South Wales, PERC added an ultrathin rear dielectric mirror that bounced missed photons back through the silicon wafer—becoming the standard behind over 90 percent of modern solar panels.

Turning sunlight straight into electricity with no moving parts sounded like parlor magic until April 25, 1954. At Bell Labs in New Jersey, chemist Calvin Fuller diffused traces of boron into arsenic-doped silicon strips while physicists Daryl Chapin and Gerald Pearson wired up the contacts, creating the first practical silicon solar cell. At six percent efficiency, it powered a miniature Ferris wheel and a radio transmitter—yet at hundreds of dollars per watt, only satellites like Vanguard 1 in 1958 could afford it.

Two forces carried solar panels from orbit onto rooftops and deserts: device physics and relentless factory learning. In 1983 at the University of New South Wales in Sydney, Martin Green’s team invented the PERC cell—adding a microscopically thin insulating layer on the wafer’s back that stopped lost electrons from recombining and reflected unabsorbed light back for a second pass. Decades later, as automated wafer slicing, silver-paste printing, and massive Asian manufacturing lines scaled up, PERC became the global workhorse. Module prices plunged more than ninety-nine percent, making solar photovoltaics the cheapest new source of electricity in history across much of the world.

Rapid scale also created real supply-chain tensions: energy-heavy polysilicon refining has relied heavily on coal power and faced forced-labor allegations in regional supply chains, while millions of aging panels will soon require dedicated glass, silver, and silicon recycling.

**Harms and people left out:** Polysilicon manufacturing has relied heavily on coal-fired electricity and drawn human-rights and forced-labor concerns in parts of the supply chain, while aging solar installations create a growing panel-recycling challenge.

<details>
<summary><strong>Next-morning check:</strong> How did Martin Green's 1983 PERC design boost the efficiency of silicon solar cells?</summary>

- **A.** A rear dielectric passivation layer cut electron loss and bounced unabsorbed sunlight back into the silicon wafer. *(correct)*
- **B.** It replaced silicon wafers with sheets of liquid selenium.
- **C.** It focused sunlight through curved glass lenses mounted over every rooftop.
- **D.** It spun the panels continuously to cool them in afternoon wind.

PERC (Passivated Emitter and Rear Cell) reduced rear-surface electron recombination and reflected unabsorbed long-wavelength light back into the silicon for a second chance at conversion.
</details>

**Sources**

- [April 25, 1954: Bell Labs Demonstrates the First Practical Silicon Solar Cell](https://www.aps.org/apsnews/2009/04/bell-labs-silicon-solar-cell) (American Physical Society (APS News), free) — Primary historical narrative of Chapin, Fuller, and Pearson's 1954 6%-efficient silicon solar battery.
- [Solar Cell — History and Technology](https://www.britannica.com/technology/solar-cell) (Encyclopædia Britannica, free) — Covers silicon p-n junctions, space deployment, efficiency advances, and cost decline.
- [Martin Green — PERC Solar Photovoltaic Technology](https://qeprize.org/winners/martin-green) (Queen Elizabeth Prize for Engineering (2023), free) — Award profile documenting the 1983 UNSW PERC solar cell invention and global adoption.
- [Passivated Emitter and Rear Cell (PERC) — Millennium Technology Prize 2022](https://millenniumprize.org/winners/passivated-emitter-and-rear-cell-perc/) (Technology Academy Finland, free) — Technical summary of rear passivation and global solar cost reduction.

---

## Human review checklist

Before wiring these entries into `#96` and `#97`, confirm:

- [ ] Historical dates, places, names, and technical mechanisms verified against the linked sources.
- [ ] Non-European origins, harms, and overlooked contributors read accurately and without editorial moralizing.
- [ ] Each `public/art/breakthroughs/*.webp` plate checked at full size and card size in daylight and dusk (no text, no portraits, clear silhouette).
- [ ] Proposed unlocks and sparks outside `#97`, `#107`, and `#108` approved, adjusted, or swapped.
- [ ] Era loops and unveiling fanfare auditioned at game volume (OpenAI Sound prompts and mastering notes live in [MUSIC.md](../MUSIC.md#history-of-science)).
