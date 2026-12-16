#!/bin/sh
# 路線平衡模擬：每條路線 × 三種策略各跑 N 局（預設 300），輸出平均數值與綜合分數。
# 綜合分數 = gdp、budget、stability、approval、legitimacy、trade、readiness 平均值的平均（越高越好）。
N=${1:-300}
for d in tw_us_defense tw_deterrence tw_pragmatic tw_economy_first cn_growth_order cn_hardline cn_tech cn_pragmatic_trade; do
  case $d in tw_*) P=taiwan;; *) P=china;; esac
  for st in idle random greedy; do
    DOCTRINE=$d PLAYER=$P STRATEGY=$st node tools/simulate.mjs $N | awk -v d=$d -v st=$st '/平均/{sum+=$3; n++; line=line" "$1"="$3} /例外/{ex=$0} /緊張度峰值/{t=$2} END{printf "%-20s %-7s 綜合 %.1f |%s | %s | %s\n", d, st, sum/n, line, t, ex}'
  done
done
