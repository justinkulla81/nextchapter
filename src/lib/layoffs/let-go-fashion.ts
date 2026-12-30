// Clothing and footwear companies, for the "who is hiring" list on /after-a-layoff. Our industries have no group of their own for them:
// they sit in consumer goods (beside food and household brands), general retail, or a wrong one, so someone let go by Nike was shown
// Procter & Gamble and Mars. Names are normalizeOrgName() keys. Department and discount stores stay in retail. Add a line when one is missing.

export const FASHION = 'Clothing & Footwear'

export const FASHION_COMPANIES: ReadonlySet<string> = new Set([
  'abercrombie & fitch', 'adidas', 'adidas group', 'allbirds', 'amer sports', 'american eagle outfitters', 'arcteryx', 'aritzia', 'asics', 'birkenstock', 'boot barn', 'brooks',
  'burberry', 'caleres', 'calvin klein', 'capri holdings', 'carhartt', 'carters', 'chanel', 'childrens place', 'coach', 'cole haan', 'columbia sportswear', 'converse', 'crocs',
  'deckers outdoor', 'designer brands', 'duluth trading', 'eddie bauer', 'everlane', 'express', 'fabletics', 'fanatics', 'fashion nova', 'foot locker', 'g iii apparel group', 'gap', 'genesco',
  'gildan', 'gucci', 'guess', 'h&m', 'hanesbrands', 'hermes', 'hoka', 'j crew', 'kate spade', 'keen footwear', 'kering', 'kontoor brands', 'lands end', 'levi strauss', 'lululemon', 'lululemon athletica',
  'lvmh', 'michael kors', 'new balance', 'nike', 'north face', 'old navy', 'on running', 'oxford industries', 'patagonia', 'puma', 'pvh', 'ralph lauren', 'red wing shoes', 'reebok',
  'salomon', 'skechers', 'skims', 'steve madden', 'stitch fix', 'tapestry', 'timberland', 'tommy hilfiger', 'tommy hilfiger bv', 'torrid', 'tory burch', 'ugg', 'under armour',
  'uniqlo', 'urban outfitters', 'vans', 'vf', 'victorias secret', 'vuori', 'wolverine world wide', 'zara',
])
