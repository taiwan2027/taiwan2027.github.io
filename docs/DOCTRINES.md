# 國家路線（v0.5 P3）

資料：`src/data/doctrines.js`；規則：`src/engine/doctrine.js`。開局選角後選路線；路線決定外交／軍事／經濟傾向與起始數值，加成行動效果 ×1.5（正向、非財政），不合路線的行動多 1 點行動點，並調整事件分類權重與政黨態度。中途調整：間隔 ≥2 季、2 點、合法性 −3、穩定 −1，新路線起始效果只生效一半。

## 平衡模擬（每條路線 × 三種策略各 300 局，40 季；`sh tools/doctrine-balance.sh 300`）

綜合分數 = 七項國家數值平均。

```
tw_us_defense        idle    綜合 51.3 | gdp=30 budget=37 stability=37 approval=35 legitimacy=77 trade=72 readiness=71 
tw_us_defense        random  綜合 49.1 | gdp=32 budget=37 stability=32 approval=28 legitimacy=72 trade=72 readiness=71 
tw_us_defense        greedy  綜合 75.6 | gdp=75 budget=62 stability=82 approval=70 legitimacy=80 trade=90 readiness=70 
tw_deterrence        idle    綜合 52.0 | gdp=30 budget=38 stability=39 approval=37 legitimacy=77 trade=72 readiness=71 
tw_deterrence        random  綜合 50.1 | gdp=32 budget=41 stability=34 approval=29 legitimacy=72 trade=72 readiness=71 
tw_deterrence        greedy  綜合 72.6 | gdp=75 budget=72 stability=71 approval=52 legitimacy=79 trade=90 readiness=69 
tw_pragmatic         idle    綜合 52.4 | gdp=30 budget=40 stability=40 approval=37 legitimacy=77 trade=72 readiness=71 
tw_pragmatic         random  綜合 52.4 | gdp=34 budget=48 stability=37 approval=33 legitimacy=72 trade=72 readiness=71 
tw_pragmatic         greedy  綜合 75.4 | gdp=75 budget=46 stability=83 approval=77 legitimacy=89 trade=90 readiness=68 
tw_economy_first     idle    綜合 52.3 | gdp=30 budget=39 stability=40 approval=37 legitimacy=77 trade=72 readiness=71 
tw_economy_first     random  綜合 52.3 | gdp=33 budget=55 stability=33 approval=29 legitimacy=72 trade=73 readiness=71 
tw_economy_first     greedy  綜合 76.7 | gdp=78 budget=53 stability=85 approval=76 legitimacy=79 trade=100 readiness=66 
cn_growth_order      idle    綜合 54.6 | gdp=39 budget=18 stability=48 approval=58 legitimacy=77 trade=71 readiness=71 
cn_growth_order      random  綜合 51.4 | gdp=32 budget=25 stability=43 approval=48 legitimacy=72 trade=69 readiness=71 
cn_growth_order      greedy  綜合 73.1 | gdp=81 budget=14 stability=99 approval=76 legitimacy=72 trade=100 readiness=70 
cn_hardline          idle    綜合 51.6 | gdp=36 budget=12 stability=42 approval=53 legitimacy=76 trade=71 readiness=71 
cn_hardline          random  綜合 49.3 | gdp=31 budget=22 stability=39 approval=41 legitimacy=72 trade=69 readiness=71 
cn_hardline          greedy  綜合 78.7 | gdp=81 budget=71 stability=85 approval=71 legitimacy=73 trade=100 readiness=70 
cn_tech              idle    綜合 53.7 | gdp=39 budget=16 stability=46 approval=57 legitimacy=76 trade=71 readiness=71 
cn_tech              random  綜合 51.3 | gdp=32 budget=25 stability=42 approval=46 legitimacy=73 trade=70 readiness=71 
cn_tech              greedy  綜合 74.3 | gdp=76 budget=48 stability=88 approval=73 legitimacy=70 trade=95 readiness=70 
cn_pragmatic_trade   idle    綜合 54.9 | gdp=39 budget=19 stability=49 approval=58 legitimacy=77 trade=71 readiness=71 
cn_pragmatic_trade   random  綜合 51.6 | gdp=32 budget=26 stability=43 approval=47 legitimacy=72 trade=70 readiness=71 
cn_pragmatic_trade   greedy  綜合 71.0 | gdp=81 budget=14 stability=87 approval=72 legitimacy=73 trade=100 readiness=70 
```

結論：同一國家內各路線差距 ≤ 8 分；每種策略下的最佳路線都不同（台灣：idle 務實交流、random 務實／經濟、greedy 經濟優先；中國：idle 務實緩和、random 穩增長／務實、greedy 強硬施壓），沒有一條路線在三種策略都最好。
