THE ZOMBIE AD FINDER — free giveaway from Build It With AI, Episode 51
https://www.youtube.com/@jonathangatz

WHAT IT IS
One self-contained HTML page that reads your own media plan and your ad platform's
monthly campaign export and totals the spend your plan never approved: campaigns still
spending after the plan ended them, campaigns that appear in no plan row, months spent
before a campaign's start, and months over their own caps. It also keeps two honest side
lists that join no total — months that spent real money and bought no lead, and planned
campaigns that went quiet without anyone noticing. Everything runs in your browser.
Nothing is uploaded.

FILES
  tool.html        the real tool (open it, press "Try the sample business")
  index.html       the landing page
  PROMPTS.txt      the three exact prompts from the episode
  v1.html + v1_engine.js   the first build — WRONG ON PURPOSE, kept runnable, lies annotated
  v2.html + v2_engine.js   the ruthless rebuild — WRONG the other way, kept runnable
  SPEC.md          the written contract both implementations were built from
  checker.py       an independent Python implementation of the same spec
                   (python3 checker.py plan.csv ads.csv)
  sample/          Dovetail Garage Door Co. — a fictional ad account, 23 months,
                   every fault planted on purpose (incl. a wrecked export)
  zombie-ad-finder-kit.zip   all of the above in one download

YOUR OWN FILES
The ads file: in your ad platform, download the campaign report segmented by month as
CSV, and retitle the columns to Month, Campaign, Status, Spend, Clicks, Conversions
(months as YYYY-MM). The plan file is one you type yourself, once — every campaign you
MEANT to run: Campaign, Starts, Ends, Monthly Cap, with Ends left blank for ongoing
campaigns. Dates are YYYY-MM-DD. The three dials — audit window, cap tolerance, no-lead
floor — are yours to set. A flag is a question to take to your ad account, your agency
or your own memory of what you approved — never proof of anything about a person.

Fictional sample data. Not financial or advertising advice.
