// ElevenLabs Sound Effects v2. Each path is relative to assets/audio/.
// IDs identify original takes. The other combat layers are built by tools/render_combat_variations.py.
export const effectFiles = {
  swing: ['combat/swing.wav', 'combat/swing-2.wav', 'combat/swing-3.wav'], // jLE9VOwST7oK0QQufTMo
  hit: ['combat/hit.wav', 'combat/hit-2.wav', 'combat/hit-3.wav'], // v3W4Uq9lQU60cZnY9vfa
  parry: ['combat/parry.wav', 'combat/parry-2.wav', 'combat/parry-3.wav'], // 4iP3T01vGiNLYT0TYIGK
  block: ['combat/block.wav', 'combat/block-2.wav', 'combat/block-3.wav'], // IFkMzGGAThvr453C7RRu
  heavy: ['combat/heavy.wav', 'combat/heavy-2.wav', 'combat/heavy-3.wav'], // CBSg1WXNgwCLZgG6cmsJ
  lance: ['combat/lance.wav', 'combat/lance-2.wav', 'combat/lance-3.wav'], // 6h9J82uoCdaPACiZCSOC
  dash: ['combat/dash-2.wav', 'combat/dash-3.wav'], // swing + lance
  critical: ['combat/critical-2.wav', 'combat/critical-3.wav'], // hit + parry
  step: ['characters/step.wav', 'characters/step-2.wav', 'characters/step-3.wav'], // xzC6nX6LFjuQa13sGuEb
  roll: ['characters/roll.wav', 'characters/roll-2.wav', 'characters/roll-3.wav'], // OaLJ3xK5RPJW9mvxFiMa
  maleAttack: ['characters/maleAttack.wav', 'characters/maleAttack-2.wav', 'characters/maleAttack-3.wav'], // OYD1wywExt073o6dIQc7, YHcP3GTlwnuDIg4OHaAJ, Z5HbRbiwYGQnZxf5Jchd
  maleHeavy: ['characters/maleHeavy.wav', 'characters/maleHeavy-2.wav', 'characters/maleHeavy-3.wav'], // aPkTP1VdZ6bt5EFgAC2C, oso8c1dd2gTwJXk8vvBv, z1gCnfKlyyMR23Chkl7y
  maleRoll: ['characters/maleRoll.wav', 'characters/maleRoll-2.wav'], // 87LkneV39jvVS89YbS3M, ezOpXkeXKGq6d9KcRBT9
  maleHurt: ['characters/maleHurt.wav', 'characters/maleHurt-2.wav', 'characters/maleHurt-3.wav'], // 4vgCsBMrxjNb7pED98le, 80Whc2gRkkfPYqnNHmOj, iTjTV0lcyd4WlQp8lDmC
  maleDeath: ['characters/maleDeath.wav', 'characters/maleDeath-2.wav'], // 9Hh0DIMczUaGE8hdBqdn, hJ8rTn5NL9Skk7gO8o1L
  hurt: ['characters/hurt.wav', 'characters/hurt-2.wav', 'characters/hurt-3.wav'], // KVULb3Pn3Znh2D3CYKLD
  flask: ['characters/flask.wav'], // 5JcOwlXIScM9loWwXb1i
  zombie: ['enemies/zombie.wav', 'enemies/zombie-2.wav', 'enemies/zombie-3.wav'], // WhFIbGrqziNIYRQivQ3r
  elder: ['enemies/elder.wav', 'enemies/elder-2.wav', 'enemies/elder-3.wav'], // PY1ce2E9uDLTBmkmWKwZ
  // Regent layers share armor, crystal and impact tails. Both Phase takes form one pulse.
  regentRise: ['enemies/regentRise.wav'], // ERuWPFBUgpBYxEaFnCdi
  regentWindup: ['enemies/regentWindup.wav', 'enemies/regentWindup-2.wav'], // Xozxt3CbjsBAQBXIXZsA, 7qMWCula4YEBqYa6FQie
  regentStrike: ['enemies/regentStrike.wav', 'enemies/regentStrike-2.wav'], // 8NFjEArh1k598Hqpz9WD, mDlegDLkSzNOR3VQpf1T
  regentNovaWindup: ['enemies/regentNovaWindup.wav', 'enemies/regentNovaWindup-2.wav'], // Y0L2aiDsRFdoTsued1DI, jRjvkZxBqJebgM7Vnw1z
  regentNovaStrike: ['enemies/regentNovaStrike.wav', 'enemies/regentNovaStrike-2.wav'], // lfh1ApMKGQikYLhEICWW, vHAGECoWr5XwQFWxSZrS
  regentPhase: ['enemies/regentPhase.wav'], // MrqZcJfqDFkBtsWuGRHp, fFIwJ3nPfcPmUc3ymbZw
  regentDeath: ['enemies/regentDeath.wav'], // zdszFatn4K17zecX8355
  colossusPhase: ['enemies/colossusPhase.wav'], // UNPUGBnhIS7dDlEfH6s6
  colossusStrike: ['enemies/colossusStrike.wav', 'enemies/colossusStrike-2.wav'], // nGcKqytJ0Mkpx7FHF745, t6fc66UmLxud0Y4F8sEj
  colossusWindup: ['enemies/colossusWindup.wav'], // bd8v44FDytFevItxI37p
  prelatePhase: ['enemies/prelatePhase.wav'], // 7hVNdT92Th2hIpdsmAPK
  prelateStrike: ['enemies/prelateStrike.wav'], // PoqKtJHi1LL67VTQM2i8
  prelateWindup: ['enemies/prelateWindup.wav'], // oyP6cHtDe6CnahIXA7WR
  boss: ['enemies/boss.wav', 'enemies/boss-2.wav'], // 3E7g2rrreD0S9lw8idpT, 6Dko5IEpevdulgj9q3Ac
  death: ['enemies/death.wav', 'enemies/death-2.wav'], // XAmdlqFhvwjvRCnRl59L, lo5tlYx9n9anIG1rl7sj
  halvar: ['npcs/halvar.wav'], // PkE8KBpC5ycBtxmuy0rs
  vespera: ['npcs/vespera.wav'], // ZB3cA0OmNqzxLL5HXCfn
  torin: ['npcs/torin.wav'], // loEKecNM3Lyaq6HROmJL
  towerUnlock: ['world/thornwatch-unlock.wav'], // LgJGjUWmQh1iX52KQZV8
  towerDoor: ['world/thornwatch-door.wav'], // hBCQxF0s8JfnmR7BLskQ
  wind: ['world/wind.wav'], // qnfIMXCFxtyjuYberJ1n
  fire: ['world/fire.wav'], // e3G6pRjfa8TTVA444vW5
  confirm: ['ui/confirm.wav'], // aIsdlLnFOAmFhDp2bLB4
  lock: ['ui/lock.wav'], // yTK0sDrlBePep5Wsn1JV
  purchase: ['ui/purchase.wav'], // IcH5icRBjQU9hUrGXFow
};
