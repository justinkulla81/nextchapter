-- Run on production 2026-12-30. Three rows the news check filed from headlines that are not layoffs: "SpiceJet won't shut down",
-- "SpiceJet Has No Plans To Shut Down" and "Tim Sweeney's 2027 AI Layoffs Warning". They showed on the home page.
update "WarnNotice" set "dismissedAt" = now(), "dismissReason" = 'Not a layoff: headline misread'
where id in ('cmy7jmzto05w2jp08l7wfratu', 'cmy7nwuy300vqk108x5afaxu2', 'cmy852gn900aqjy08s6ikuep5') and "dismissedAt" is null;
