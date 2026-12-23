// 日期依公開慣例推估（待查證），不預測任何選舉結果。
export const TIMELINE = [
  { year: 2027, quarter: 4, headline: "中共第二十一次全國代表大會召開，確立未來五年核心發展戰略。", verify: true },
  { year: 2028, quarter: 1, headline: "台灣總統與立委選舉投票，新一屆立法院 2 月就職。", verify: true },
  { year: 2028, quarter: 2, headline: "台灣新任總統正式就職，開啟新一輪施政與外交政策。", verify: true },
  { year: 2028, quarter: 3, headline: "日本參議院選舉舉行，影響區域安全政策與經貿合作走向。", verify: true },
  { year: 2028, quarter: 4, headline: "美國總統大選投票，區域安全與貿易政策成為辯論焦點。", verify: true },
  { year: 2029, quarter: 1, headline: "美國新政府就任，重新審視與盟友的防衛承諾與貿易條約。", verify: true },
  { year: 2030, quarter: 4, headline: "美國期中選舉舉行，國會對預算與外交政策產生重大變動。", verify: true },
  { year: 2030, quarter: 4, headline: "台灣縣市長選舉展開，地方治理與中央政策落實成焦點。", verify: true },
  { year: 2031, quarter: 3, headline: "日本參議院選舉舉行，影響區域防衛合作與供應鏈穩定。", verify: true },
  { year: 2032, quarter: 1, headline: "台灣總統與立委選舉舉行，選民關注經濟與國防預算。", verify: true },
  { year: 2032, quarter: 2, headline: "台灣新任總統正式就職，啟動新一輪區域政策與社會改革。", verify: true },
  { year: 2032, quarter: 4, headline: "中共第二十二次全國代表大會召開，展現新一輪發展藍圖。", verify: true },
  { year: 2032, quarter: 4, headline: "美國總統大選舉行，影響全球地緣政治與貿易秩序。", verify: true },
  { year: 2034, quarter: 3, headline: "日本參議院選舉舉行，影響區域安全架構與經貿合作。", verify: true },
  { year: 2034, quarter: 4, headline: "美國期中選舉舉行，影響對外援助與防衛預算分配。", verify: true },
  { year: 2034, quarter: 4, headline: "台灣縣市長選舉展開，地方發展與資源分配成為核心議題。", verify: true },
  { year: 2036, quarter: 1, headline: "台灣總統與立委選舉舉行，社會對未來發展走向產生高度關注。", verify: true },
  { year: 2036, quarter: 4, headline: "美國總統大選舉行，影響全球地緣政治與貿易秩序。", verify: true },
  { year: 2037, quarter: 3, headline: "共軍建軍 110 週年，北京舉行大規模紀念活動。", verify: true },
  { year: 2037, quarter: 4, headline: "中共第二十三次全國代表大會召開，2035 目標年後的第一次黨代會。", verify: true },
  { year: 2038, quarter: 4, headline: "美國期中選舉與台灣縣市長選舉同月舉行。", verify: true },
  { year: 2040, quarter: 1, headline: "台灣總統與立委選舉舉行。", verify: true },
  { year: 2040, quarter: 4, headline: "美國總統大選舉行。", verify: true }
];

export const ARCS = [
  {
    id: "energy_security",
    title: "能源轉型與供應鏈韌性",
    countries: ["taiwan"],
    start: { year: 2027, quarter: 1 },
    scenes: [
      { headline: "天然氣存量預警，政府啟動緊急備轉容量調度計畫。", effects: { stability: -2, tension: 1 } },
      { headline: "能源轉型爭議升溫，綠能與傳統能源配比引發社會辯論。", effects: { approval: -2, legitimacy: -1 } },
      { headline: "電價調整方案出爐，民眾對生活成本壓力表達高度不滿。", effects: { gdp: -1, approval: -3 } },
      { headline: "跨域能源網建設進度受阻，地方與中央在預算分配上僵持。", effects: { budget: -2, stability: -1 } },
      { headline: "能源供應韌性評估報告發布，強調關鍵基礎設施防衛需求。", effects: { readiness: 2, tension: 2 } }
    ]
  },
  {
    id: "chip_controls",
    title: "半導體出口管制與供應鏈重組",
    countries: ["taiwan", "china"],
    start: { year: 2027, quarter: 3 },
    scenes: [
      { headline: "外國管制升級，針對關鍵製程設備的出口限制擴大。", effects: { trade: -3, "relations.china": -2 } },
      { headline: "中國宣布強化關鍵材料出口管制，以應對技術封鎖。", effects: { trade: -3, "relations.taiwan": -2 } },
      { headline: "供應鏈外移爭議升溫，企業面臨跨國營運與合規壓力。", effects: { gdp: -2, stability: -1 } },
      { headline: "技術標準分裂，兩岸企業在國際市場競爭中面臨困境。", effects: { trade: -2, "relations.usa": -1 } },
      { headline: "關鍵技術封鎖進入深水區，產業鏈重組壓力達最高點。", effects: { tension: 3, readiness: -2 } }
    ]
  },
  {
    id: "local_gridlock",
    title: "地方治理與中央政策僵局",
    countries: ["taiwan"],
    start: { year: 2031, quarter: 1 },
    scenes: [
      { headline: "縣市選後府會僵局出現，地方預算撥付程序陷入停滯。", effects: { stability: -2, approval: -1 } },
      { headline: "中央推動基礎建設計畫，遭地方政府以環境保護為由反對。", effects: { budget: -2, legitimacy: -1 } },
      { headline: "地方政府與中央在資源分配上產生嚴重對立，影響社會動能。", effects: { gdp: -1, stability: -2 } },
      { headline: "地方治理僵局導致公共服務延遲，民眾對政府效能產生質疑。", effects: { approval: -3, legitimacy: -2 } },
      { headline: "中央發布行政命令強制推動計畫，引發地方強烈抗議。", effects: { tension: 3, legitimacy: -2 } }
    ]
  },
  {
    id: "exchange_grayzone",
    title: "兩岸交流與灰色地帶摩擦",
    countries: ["taiwan", "china"],
    start: { year: 2028, quarter: 1 },
    scenes: [
      { headline: "海巡執法與對岸船隻發生摩擦，海域緊張局勢升溫。", effects: { tension: 3, "relations.china": -2 } },
      { headline: "兩岸交流團活動受限，官方溝通管道出現明顯斷層。", effects: { "relations.china": -1, stability: -1 } },
      { headline: "海纜受損事件頻傳，影響兩岸數據傳輸與網路穩定性。", effects: { readiness: -2, tension: 2 } },
      { headline: "資訊戰手段升級，虛假訊息對社會穩定造成嚴重衝擊。", effects: { stability: -3, approval: -2 } },
      { headline: "灰色地帶摩擦頻率增加，兩岸關係進入高度對峙狀態。", effects: { tension: 4, "relations.china": -3 } }
    ]
  },
  {
    id: "defense_budget",
    title: "國防預算與特別條例攻防",
    countries: ["taiwan"],
    start: { year: 2029, quarter: 2 },
    scenes: [
      { headline: "國防預算特別條例提案進入立法院，朝野辯論激烈。", effects: { budget: 2, tension: 2 } },
      { headline: "國防預算審計報告揭露交付延遲，引發輿論對軍備效率質疑。", effects: { readiness: -2, approval: -2 } },
      { headline: "國防預算審查程序放緩，部分關鍵項目獲得緊急撥款。", effects: { budget: 3, stability: -1 } },
      { headline: "國防預算與社會福利分配產生衝突，引發社會輿論對立。", effects: { approval: -2, legitimacy: -1 } },
      { headline: "國防預算審議進入關鍵階段，影響未來區域防衛能力。", effects: { readiness: 3, tension: 2 } }
    ]
  },
  {
    id: "us_commitment",
    title: "美國承諾的不確定性",
    countries: ["taiwan"],
    start: { year: 2030, quarter: 1 },
    scenes: [
      { headline: "美國國會聽證會針對區域防衛承諾提出質疑，引發盟友憂慮。", effects: { "relations.usa": -2, tension: 2 } },
      { headline: "美國軍售審查程序放緩，關鍵防禦系統交付進度受阻。", effects: { readiness: -3, "relations.usa": -1 } },
      { headline: "美國政策澄清聲明發布，試圖安撫盟友對承諾變動的疑慮。", effects: { "relations.usa": 2, stability: -1 } },
      { headline: "美國國內政治變動影響對外援助預算，盟友關係面臨壓力。", effects: { "relations.usa": -2, budget: -1 } },
      { headline: "美國防衛政策重新審視，區域安全架構面臨重大變數。", effects: { tension: 3, "relations.usa": -2 } }
    ]
  },
  {
    id: "local_debt",
    title: "地方債務與財政壓力",
    countries: ["china"],
    start: { year: 2027, quarter: 2 },
    scenes: [
      { headline: "地方債務展期壓力上升，財政部要求各省提出化解方案。", effects: { budget: -3, stability: -2 } },
      { headline: "地方政府財政赤字擴大，影響基礎設施維護與公共服務。", effects: { gdp: -2, stability: -1 } },
      { headline: "財政部啟動債務重組計畫，要求地方政府縮減非必要支出。", effects: { budget: -2, "relations.china": -1 } },
      { headline: "地方債務危機傳導至金融體系，監管機構提高風險預警。", effects: { stability: -3, gdp: -2 } },
      { headline: "財政部要求各省提交詳細債務清算報告，地方政府壓力倍增。", effects: { tension: 2, budget: -2 } }
    ]
  },
  {
    id: "youth_jobs",
    title: "青年就業與社會動態",
    countries: ["china"],
    start: { year: 2029, quarter: 4 },
    scenes: [
      { headline: "青年就業率低於預期，社會對經濟結構轉型產生焦慮。", effects: { stability: -2, approval: -2 } },
      { headline: "政府推動高科技就業計畫，試圖緩解青年失業壓力，財政負擔加重。", effects: { gdp: 1, approval: 1, budget: -2 } },
      { headline: "青年對社會流動性降低表達不滿，網路輿論壓力增加。", effects: { stability: -3, approval: -2 } },
      { headline: "地方政府與企業合作推動就業，效果仍未達預期。", effects: { gdp: -1, approval: -1 } },
      { headline: "青年就業政策與社會期望落差擴大，影響社會穩定。", effects: { stability: -3, approval: -3 } }
    ]
  }
];
