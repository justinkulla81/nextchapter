-- 2026-12-24, owner asked ("Fix probs"): layoff records that were wrong on the public pages. Nothing is deleted: a dismissed row stays on
-- file with its reason and can be restored by clearing "dismissedAt". The rules that stop new ones: src/lib/warn/filing-status.ts (state
-- revisions and withdrawals) and src/lib/warn/news-headline.ts (headlines that are not one employer's layoff).
BEGIN;

-- 1. State filings a later revision replaced, or the employer withdrew. The list is retiredFilings() run on the rows on file.
UPDATE "WarnNotice" w SET "dismissedAt" = now(), "dismissReason" = d.reason || ', 2026-12-24'
FROM (VALUES
  ('cmuz40omi0023l506wb1jbeqe', 'Rescinded by the employer (state filing)'),
  ('cmuzplykt0030l30667ddhcjp', 'Rescinded by the employer (state filing)'),
  ('cmuzpm25a003dl306t4o4dbzo', 'Rescinded by the employer (state filing)'),
  ('cmuz4dl660044k206t68kxdoz', 'Rescinded by the employer (state filing)'),
  ('cmu21bkr4005qscoqw7qmz702', 'Rescinded by the employer (state filing)'),
  ('cmvkmek2d000pl40876jsw2uq', 'Rescinded by the employer (state filing)'),
  ('cmu2qj6hx00uzscr7egj08zls', 'Replaced by a later revision of the same notice'),
  ('cmwdrza5x001gjm08d80t0ruf', 'Replaced by a later revision of the same notice'),
  ('cmu2qj5w000uyscr73fkxtfqx', 'Replaced by a later revision of the same notice'),
  ('cmu2qj73p00v0scr7obx62abe', 'Replaced by a later revision of the same notice'),
  ('cmu1tkvpj00cfsckeatp11kv3', 'Replaced by a later revision of the same notice'),
  ('cmu2qjn8500vqscr7dco8f6qy', 'Replaced by a later revision of the same notice'),
  ('cmwdrzd630021jm08fjzup8ds', 'Replaced by a later revision of the same notice'),
  ('cmu2qjnum00vrscr7rz6cj7wj', 'Replaced by a later revision of the same notice'),
  ('cmwdrzdkh0024jm0877c7hu16', 'Replaced by a later revision of the same notice'),
  ('cmu2qjder00vascr7lx3ch0dj', 'Replaced by a later revision of the same notice'),
  ('cmu2qj9km00v4scr7ol3qlcro', 'Replaced by a later revision of the same notice'),
  ('cmur6wf78000gq2uvyqr4pg1c', 'Replaced by a later revision of the same notice'),
  ('cmu2qitdk00ukscr7xxpcaafy', 'Replaced by a later revision of the same notice'),
  ('cmu2qisrs00ujscr7a2s35c15', 'Replaced by a later revision of the same notice'),
  ('cmu2qj41800uvscr78t7jorwn', 'Replaced by a later revision of the same notice'),
  ('cmur6wbjb000eq2uv161zvb3g', 'Replaced by a later revision of the same notice'),
  ('cmwdrz96f001ajm08yuf1eue6', 'Replaced by a later revision of the same notice'),
  ('cmwdrz9o9001djm08lae7354v', 'Replaced by a later revision of the same notice'),
  ('cmu2qjixr00vjscr7daavzx9j', 'Replaced by a later revision of the same notice'),
  ('cmwdrzcd4001vjm081t5868pm', 'Replaced by a later revision of the same notice'),
  ('cmu2qjjjs00vkscr7f3ztn66q', 'Replaced by a later revision of the same notice'),
  ('cmu2qjk5l00vlscr7klpy64jr', 'Replaced by a later revision of the same notice'),
  ('cmuzpm2m2003fl306iyi8o55k', 'Replaced by a later revision of the same notice'),
  ('cmu2qjibs00viscr7kmoyl9ni', 'Replaced by a later revision of the same notice'),
  ('cmw3qo389000akz08rm5zuefx', 'Replaced by a later revision of the same notice'),
  ('cmu21b6tu004yscoqrmkng3rt', 'Rescinded by the employer (state filing)'),
  ('cmxl1ytcr000jl908wxu4mjwo', 'Replaced by a later revision of the same notice'),
  ('cmxt3bnk0000vjy08ph976pc6', 'Replaced by a later revision of the same notice')
) AS d(id, reason) WHERE w.id = d.id AND w."dismissedAt" IS NULL;

-- 2. News stories that are not one employer's layoff.
UPDATE "WarnNotice" w SET "dismissedAt" = now(), "dismissReason" = d.reason || ', 2026-12-24'
FROM (VALUES
  ('cmxx8u4gn01fmjn08nkw2jhhm', 'Not a layoff: council holiday hours, and a national count for Estonia'), -- Christmas
  ('cmxw69855022ml507vnjpvc82', 'Not a layoff: Minnesota AG closes a charity'), -- Attorney General Ellison
  ('cmxvp3l8804bzjx083m3di3y0', 'Not an employer: a national monthly statistic'), -- Collective
  ('cmwdiny9b00adl508pk72rdun', 'Not a layoff: a tracker page about many companies'), -- Fierce Biotech
  ('cmx3w5mxc0009l309gxsiys3j', 'Not an employer: a stock index'), -- ASX 100
  ('cmwwidu3p0071kx082391534y', 'Not a layoff: discrimination claims dismissed'), -- Standard Chartered Bank
  ('cmx7vru4500t0l208kils0ri4', 'Not a layoff: an acquisition'), -- Labcorp
  ('cmxilksj800f6js08773ar60g', 'Not a layoff: a move that brings jobs'), -- IOA Healthcare Furniture
  ('cmweroe3200tjjt07begsqox7', 'Not a layoff: a move that keeps jobs'), -- Oppenheimer
  ('cmx4q5x0h000clb08aota9bwu', 'Not a layoff: a headquarters move'), -- Magic Leap
  ('cmxn8rm2000x9l308so8b1qwp', 'Not a layoff: the story says no new layoffs'), -- Volvo Cars
  ('cmxtsigpb000kjj08y5my8h1j', 'Not a layoff: a product launch'), -- Deel
  ('cmwdkss3w000cl2070kirabpz', 'Not a layoff: the story calls it a rumor'), -- Tencent
  ('cmxzg4qet000ajj08u98us5do', 'Duplicate of cmxtdicps008cjv087jjfa2k1 (Guggenheim Museum)'), -- Guggenheim Just
  ('cmwrmn4od00aukz09v7gyq9es', 'Duplicate of the Lufthansa row cmwo6bcba000nl8082cd7i2ah') -- Frankfurt and Munich Airports
) AS d(id, reason) WHERE w.id = d.id AND w."dismissedAt" IS NULL;

-- 3. Real layoffs filed under the wrong name.
UPDATE "WarnNotice" w SET employer = d.employer, "normalizedEmployer" = d.norm, "companyId" = d.company
FROM (VALUES
  ('cmxy0ov9700i7l208l8nyhgei', 'Paramount', 'paramount', 'cmv9qhxfr0is2kz061wk38c7s'),               -- Hollywood mogul David Ellison
  ('cmy1cq870005ul908y5y4gbad', 'Epic Games', 'epic games', 'cmu3104tg0014sc415ggqewre'),              -- Epic (the story is about Epic Games)
  ('cmy16aqj10066l508rcilo9b8', 'Playwrights'' Center', 'playwrights center', 'cmy16aqma0067l508m6dd1heh'), -- was linked to Playwright
  ('cmxxlpg1m01xpl808l2j9xfni', 'City of Clearwater', 'city of clearwater', 'cmwevhm7g00whjs08xsfelnhz'),
  ('cmxzqv0ci00g4m4024x3m5n0f', 'City of Palm Coast', 'city of palm coast', 'cmvah41es06gzl606eermk3i4')  -- was linked to Palm Coast Staffing
) AS d(id, employer, norm, company) WHERE w.id = d.id;

-- 4. "L3" is not a state (Playtika, Israel).
UPDATE "WarnNotice" SET state = NULL WHERE id = 'cmx63hjc30096l308fnbqfgcw' AND state = 'L3';

COMMIT;
