#!/bin/sh
# 平衡矩陣：台灣三黨與中國 × idle／random／greedy 各 GAMES 局（預設 300），再跑四種偏好策略。用法：sh tools/matrix.sh
cd "$(dirname "$0")"
G=${GAMES:-300}
run() { out=$(PLAYER=$1 PARTY=$2 STRATEGY=$3 node simulate.mjs $G 2>&1)
  echo "$1 ${2:--} $3 | $(echo "$out" | grep -E '例外' | tr -s ' ') | $(echo "$out" | grep -E '^  (budget|gdp|stability|readiness|approval) ' | sed -E 's/^  ([a-z]+) +平均 ([0-9]+)，≥95 的局 ([0-9]+)%，≤5 的局 ([0-9]+)%/\1 \2(\3\/\4)/' | tr '\n' ' ')"
  echo "$out" | grep -E '大戰略|戰時：' | sed 's/^/    /'; }
for p in hc ca xs; do run taiwan $p random; done
run taiwan "" idle; run taiwan "" greedy
run china "" random; run china "" idle; run china "" greedy
GAMES=$G node strategies.mjs 2>&1 | sed 's/^/  策略 /'
