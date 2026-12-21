-- 2026-12-19, owner approved ("Fix the headline-fragment employer names").
-- Reported layoffs (source MANUAL_ANNOUNCEMENT) whose employer was a piece of the headline ("SAP Weighs", "Goldman Sachs Ties",
-- "Where Did America"), a place, a person or a description. Read from each row's stored headlines (LayoffNewsMention); the four
-- whose headline named no employer were looked up (DSquared Hospitality, Super Technologies, Securitas). One UPDATE per row group;
-- nothing is deleted: a row that is not a layoff, or repeats one already on file, is dismissed with the reason, and can be restored.
-- Not changed: "N.J. bank" (cmvzxz7dd009yjt08b99ru9it), whose story could not be read.

BEGIN;

-- 1. Not one employer's layoff: a roundup, a forecast, an office closure, a country, a person.
UPDATE "WarnNotice" SET "dismissedAt" = now(), "dismissReason" = 'Not an employer''s layoff (headline fragment as employer), 2026-12-19'
WHERE "dismissedAt" IS NULL AND id IN (
  'cmwu4nomr00bjjs08ypv3ypsi', -- A Stack of 11 Michigan (a roundup of WARN notices)
  'cmxak802k00ehjp08sdn8zk3e', -- Artificial Intelligence (WEF survey)
  'cmwqk29px00b8l5081tbxe6br', -- Did DOGE (newsletter)
  'cmxjbapqc00eejg08www6guz5', -- FIA orders Russia (office closure order)
  'cmvr6x3k600bakw08gni45jcp', -- Fresh wave of N.J. (a roundup of WARN notices)
  'cmxadskod00dql509rk34si9n', -- Goldman Counts (Goldman's estimate of US AI layoffs)
  'cmxdlja1000c4l208m5eqwawa', -- Goldman Sachs Ties (same estimate)
  'cmwomsh8600dwl008dkbrg8i0', -- GTA (developers fear cuts)
  'cmxp9ma0x000kl808ldcor7k0', -- Hungary (consular office closes)
  'cmxkv0emh0007l908nqamrzuu', -- Iran (offices closed for flu)
  'cmx50w1p4009hl809vbrj4eb9', -- Killeen (offices closed for a day)
  'cmwwt3x6400c7l808spycv33n', -- Lisa Baker (senator closes offices)
  'cmw3xkp8t000bjp07yjmfxwc2', -- Lowest October Level Since 2023 (monthly statistics)
  'cmwtw2sv8000yjj08umf9clwi', -- N. Korea
  'cmww5isf9000rlf08mwgl3pzf', -- North Korea
  'cmwvrzebz00eejq09v8p4kqum', -- North Korea
  'cmwwids9l006vkx08f5jxz3fg', -- North Korea Abruptly
  'cmwu2i6rc0009js08vfm03w2m', -- North Korea Threatens
  'cmwwidqw7006tkx08vsggpgi9', -- Switzerland (office in North Korea closes)
  'cmxd8oafz00emjp084tcfcg9w', -- Nearly (monthly statistics)
  'cmwp4m76r00ahjh09dhm06kbt', -- No ("no layoffs" condition)
  'cmx827fqk00gljp09ls944lhe', -- Police (misconduct probe closed)
  'cmww7nxv5001nlf08thu7acti', -- Pre-holiday (a roundup)
  'cmx3f0rds00u8l2095jpu04l3', -- Proposed Labor Rule (forecast for caddies)
  'cmxg5ord7001sjp08t24cv31v', -- Records Reveal (a roundup of North Texas notices)
  'cmwj69sod000glb0832fnccv3', -- Rep. Mark Messmer (district office closes)
  'cmvifun5w00bal809c6xj0wp3', -- South Korea's Top 5 Banks (five employers in one figure)
  'cmxdf3x3000coid08dyw3ld52', -- Where Did America (monthly statistics)
  'cmxf1141n01qbl608tikrba8t'  -- UniCredit Maps Out (a bidder's plan for Commerzbank, not a layoff announced by the employer)
);

-- 2. The same layoff as a row already on file: dismissed, pointing at the row kept.
UPDATE "WarnNotice" w SET "dismissedAt" = now(), "dismissReason" = 'Duplicate of ' || d.keep || ' (headline fragment as employer), 2026-12-19'
FROM (VALUES
  ('cmvrdciuo00azl309db81g0ln', 'cmvrrnc740080l608grgfa7j8'), -- Artiva halts AlloNK development -> Artiva Biotherapeutics
  ('cmvs32e1b00cll608yjh52vmq', 'cmvrrnc740080l608grgfa7j8'), -- Artiva halts AlloNK therapy
  ('cmw9l7fw3008rii08cc6820y6', 'cmw9l76pf008pii08uccdw4ij'), -- Commercial -> Boeing
  ('cmw9nc3sc000yl608hxp5govx', 'cmw9l76pf008pii08uccdw4ij'), -- Commercial
  ('cmw9y2atu008xl608jmbm0s0i', 'cmw9l76pf008pii08uccdw4ij'), -- Commercial Airplanes
  ('cmw9vwr8f000wl807ystfgicz', 'cmw9l76pf008pii08uccdw4ij'), -- Commercial Jet
  ('cmw9nc4vt0011l6086q57vkzv', 'cmw9l76pf008pii08uccdw4ij'), -- Commercial Plane
  ('cmw9nca9u0016l6080lgylmzj', 'cmw9l76pf008pii08uccdw4ij'), -- Planemaking
  ('cmx9scjq700gnl608xvsa8q6j', 'cmx96wzid000ml3082lyjsens'), -- Combined Workforce Days -> Archer Aviation
  ('cmvsz82ak00b7jv08cq6qjmny', 'cmvsssbay00dhjs08vmfm1ukm'), -- Disney theme parks division -> Disney (Experiences)
  ('cmvsz7wf400b4jv08fpoquyfd', 'cmvsssbay00dhjs08vmfm1ukm'), -- Disney's theme parks division
  ('cmw4gvjwb000cl808mz7tnqis', 'cmw37urbc00hrjs07pkmm4ohb'), -- Dutch airline KLM -> KLM
  ('cmvsfxdyj00b6l608ygl9psto', 'cmvr0hy7e00atl608pve8mvo5'), -- Dutch govt -> Government of the Netherlands
  ('cmwotw50m00biif08tevib9vx', 'cmwo6bcba000nl8082cd7i2ah'), -- Frankfurt -> Lufthansa
  ('cmwoplsly00vxl008mowtqovq', 'cmwo6bcba000nl8082cd7i2ah'), -- Struggling Flagship Airline -> Lufthansa
  ('cmwacfh3i00ccjm07yzqvzv9j', 'cmw9trlwx000wjs08bhtreju1'), -- Killing Floor 3 developer Tripwire -> Tripwire Interactive
  ('cmwaaxdmr00a1l508l1mswvqh', 'cmw9trlwx000wjs08bhtreju1'), -- Killing Floor 3 Studio Tripwire
  ('cmwau7nh200bll007sw46ting', 'cmw9trlwx000wjs08bhtreju1'), -- Killing Floor studio Tripwire
  ('cmwomsda100dtl008p8zw0p3y', 'cmwmiasiy0095jj08onv60ez4'), -- MP deeply concerned by BAE -> BAE Systems
  ('cmwmbvbf3000ajq08wqq0502v', 'cmwmiasiy0095jj08onv60ez4'), -- UK's BAE Systems -> BAE Systems
  ('cmx827cq700gijp09tjenuzz5', 'cmx8mwln4009pjt08hs7atb4v'), -- N.J. (security firm, 105) -> Securitas Security Services WARN filing (106)
  ('cmxhep3gx001qjp08ljk7myp7', 'cmxg1efns00ixl5080sp6za3q'), -- Northeast Philadelphia distributor Almo -> Almo
  ('cmw2sv1ik00c0l907m1efxg88', 'cmw2bc54o000hl3081ugkfhl8'), -- Northfield-based Medline -> Medline Industries WARN filing
  ('cmwu6shhr000ggw09slwmwfg9', 'cmwvhy0ps000ejv09if57bni9'), -- Peter Warren Flags Half-Year Loss -> Peter Warren Automotive
  ('cmxqp23zp009tl908viklx30x', 'cmxq3n4ae0140l608onasg64b'), -- Remaining -> EyePoint
  ('cmwntgblr0027jh08t5sklphf', 'cmlo6d35cbc7189d7e459636a'), -- Montreal and Quebec Studios -> Ubisoft
  ('cmwub36s600c1jp09h2fhsqdg', 'cmwufd4hh00g8jv08qq7k54vf'), -- Singapore -> Seatrium
  ('cmwymuulh00crjm08zxqewadh', 'cmwymv0ph00czjm0858e07c4g'), -- Swiggy's Instamart -> Swiggy Instamart
  ('cmwylet0i00kcle09dc0zpk2t', 'cmwymv0ph00czjm0858e07c4g'), -- Swiggy's quick commerce arm Instamart
  ('cmxd28r1700c0im080hhg0gck', 'cmx9lxdyk001pjx08sh20wlvb'), -- Teads Launches Cost Reduction Program -> Teads Holding
  ('cmvr6xb9000bokw08zpqbv5yb', 'cmvqc63e704jhla08a9171fjd'), -- Teva telegraphs -> Teva Pharmaceuticals WARN filing
  ('cmwy493bb000ll208pnbz2ahx', 'cmwrzhwoj00a2l609x40i3rls'), -- SAP Considers -> SAP
  ('cmx1t5g2w00vbjq08xkqtkfyc', 'cmwrzhwoj00a2l609x40i3rls'), -- SAP Mulls
  ('cmwxtjapz000fl20955xwa8qj', 'cmwrzhwoj00a2l609x40i3rls'), -- SAP Weighs
  ('cmx1hqioq00mtjp08ajrajrtg', 'cmwrzhwoj00a2l609x40i3rls')  -- Watch SAP
) AS d(drop_id, keep)
WHERE w.id = d.drop_id AND w."dismissedAt" IS NULL;

-- 3. Companies the real employers need that the directory did not have.
INSERT INTO "Company" (id, name, "canonicalNameNormalized", "updatedAt")
SELECT 'cfix' || substr(md5(v.k), 1, 21), v.n, v.k, now()
FROM (VALUES
  ('ASR Nederland', 'asr nederland'),
  ('Centrica', 'centrica'),
  ('doValue', 'dovalue'),
  ('Generali', 'generali'),
  ('Lloyd''s of London', 'lloyds of london'),
  ('Castel Malawi', 'castel malawi'),
  ('Nine Entertainment', 'nine entertainment'),
  ('Peddler''s Son', 'peddlers son'),
  ('Hello Sunshine', 'hello sunshine'),
  ('Super Technologies (Superbet)', 'super technologies superbet'),
  ('DSquared Hospitality Company', 'dsquared hospitality'),
  ('Bradford Teaching Hospitals NHS Foundation Trust', 'bradford teaching hospitals nhs foundation trust'),
  ('Hamilton Health Sciences', 'hamilton health sciences'),
  ('Government of the Netherlands', 'government of the netherlands')
) AS v(n, k)
ON CONFLICT ("canonicalNameNormalized") DO NOTHING;

-- 4. Renamed to the real employer and pointed at its company.
UPDATE "WarnNotice" w SET employer = r.name, "normalizedEmployer" = r.norm, division = COALESCE(r.division, w.division), state = COALESCE(r.st, w.state),
  "companyId" = COALESCE((SELECT id FROM "Company" WHERE "canonicalNameNormalized" = r.company_key), w."companyId")
FROM (VALUES
  ('cmx4hlkec008wl60876cqlyvx', 'ASR Nederland', 'asr nederland', 'asr nederland', NULL, NULL),
  ('cmwp6r00600fojh09u4ye65p4', 'Centrica', 'centrica', 'centrica', NULL, NULL),
  ('cmw1hp4ko000ol008qulblrtt', 'Roundabout Entertainment', 'roundabout entertainment', 'roundabout entertainment', NULL, NULL),
  ('cmx4o13ce00uxju08q71k3tsx', 'doValue', 'dovalue', 'dovalue', NULL, NULL),
  ('cmw2zaj2q00bdkx07e9j2rmlr', 'City of Greensboro', 'city of greensboro', 'city of greensboro', NULL, 'NC'),
  ('cmwvbiiid000vjv0868pcc4hm', 'Banco Inter', 'banco inter', 'banco inter', NULL, NULL),
  ('cmvl4b43s00e4l508buvsomfr', 'Generali', 'generali', 'generali', NULL, NULL),
  ('cmxjdfdqi0009i408wgyvenmv', 'Lloyd''s of London', 'lloyds of london', 'lloyds of london', NULL, NULL),
  ('cmwix0p2s03p9kz07dcuwocha', 'Castel Malawi', 'castel malawi', 'castel malawi', NULL, NULL),
  ('cmxf7feaw00bvi708bugorc81', 'Merlin Labs', 'merlin labs', 'merlin labs', NULL, NULL),
  ('cmwlfpw24008pl2084jd4q6ur', 'Nine Entertainment', 'nine entertainment', 'nine entertainment', NULL, NULL),
  ('cmvr0hy7e00atl608pve8mvo5', 'Government of the Netherlands', 'government of the netherlands', 'government of the netherlands', 'civil service', NULL),
  ('cmw3p0csf00azl608pxi5xm5h', 'Oakland Arena and Coliseum', 'oakland arena and coliseum', NULL, NULL, 'CA'),
  ('cmvvatjpe008jl308yyzelif5', 'Comcast', 'comcast', 'comcast', NULL, 'PA'),
  ('cmxhrk24200f4js09xucp5qxq', 'Peddler''s Son', 'peddlers son', 'peddlers son', NULL, 'AZ'),
  ('cmvvh93e900d7kz09rd81cvhh', 'Hello Sunshine', 'hello sunshine', 'hello sunshine', NULL, NULL),
  ('cmx7chf2w00dhjh08wd50x8og', 'Super Technologies (Superbet)', 'super technologies superbet', 'super technologies superbet', NULL, NULL),
  ('cmv6c0boy001ei906xyup6o0p', 'Telia', 'telia', 'telia', NULL, NULL),
  ('cmvr0hpbt00all608luvhmd0n', 'DSquared Hospitality Company', 'dsquared hospitality', 'dsquared hospitality', NULL, 'WA'),
  ('cmwotw1lf00beif085phlckrj', 'Bradford Teaching Hospitals NHS Foundation Trust', 'bradford teaching hospitals nhs foundation trust', 'bradford teaching hospitals nhs foundation trust', NULL, NULL),
  ('cmxiwa3q8000ll508kzzsmyvy', 'Hamilton Health Sciences', 'hamilton health sciences', 'hamilton health sciences', NULL, NULL),
  ('cmw54gb9f00a0ld08y3r1n051', 'Heidi Health', 'heidi health', 'heidi health', NULL, NULL),
  ('cmxns2fmf00e3jv08rg7vcri1', 'Commonwealth Financial Network', 'commonwealth financial network', 'commonwealth financial network', NULL, 'MA'),
  ('cmxg1efns00ixl5080sp6za3q', 'Almo', 'almo', 'almo', NULL, 'PA'),
  ('cmvsssbay00dhjs08vmfm1ukm', 'Disney', 'disney', 'disney', 'Disney Experiences', NULL),
  ('cmx6r1don0011jx097l0qjq2l', 'Kroger', 'kroger', 'kroger', 'Fred Meyer', 'OR'),
  ('cmwmiasiy0095jj08onv60ez4', 'BAE Systems', 'bae systems', NULL, NULL, NULL)
) AS r(id, name, norm, company_key, division, st)
WHERE w.id = r.id;

COMMIT;
