// 每季頭條：年表上的大事（日期依公開慣例推估，待查證，不預測任何選舉結果），和八條背景故事線（每季往前走一幕）。
// hot：那一季正在圍海或打仗時的寫法。truce：打過仗、停火還不到三年時的寫法。
// 兩邊都看得到的故事線，寫法要兩邊都說得通；「對岸」的關係由引擎換成對方（src/engine/world.js）。
/** 做了最大的那幾個決定，下一季的頭條（決定和結果的寫法見 extremes.js；罷免案開票那一季，選舉結果本來就是頭條）。 */
export const BIG_HEADS = {
  taiwan: {
    open_conflict: { first: "各國的頭版是同一張圖：一條時間軸，第一格寫著四點十分，台灣。" },
    declare_independence: { ok: "宣布獨立以後的第一季：有人放鞭炮，有人去銀行排隊，兩邊的隊伍在同一條街。", no: "宣布獨立沒有成。各國的聲明都只有兩行，第二行都是「事前不知情」。" },
    accept_unification: { no: "立法院退回談統一的提議。一份報紙的標題是「還好」，另一份是「還沒」。" },
    cc_topple: { filed: "總統罷免案成立，六十天內投票。做旗子的工廠，同一天接到兩邊的訂單。", half: "行政院長去職，總統沒有。新的院長上任第一天，先問會議室在幾樓。", short: "罷免總統和倒閣都沒有過。立法院門口的兩群人，在同一個時間散會。" },
  },
  china: {
    open_conflict: { first: "國外的報紙，第一行就寫是誰先開的火。國內的報紙，那一行是空的。" },
    cn_purge: { ok: "人事調整完成，頭版登了一張合照。每個人之間的距離，比去年寬。", no: "人事調整「暫緩」，公告只登了半天。存下來的人，比看到的人多。" },
    cn_regime_pressure: { ok: "台灣有幾位縣市長在同一個星期要求恢復對話，國內的報紙登了四天。", no: "台北公布一份名單，外電登了全文。國內的報紙，那一天登的是天氣。" },
    declare_unification: { no: "「完成統一」登了三天頭版，第四天換成別的，沒有一份公告說為什麼。" },
  },
};

/** 這一季船圍上來（block）、或打起來（war）：頭條先說這件事。 */
export const HOT_HEADS = {
  taiwan: { block: "對岸宣布「管控」台灣海峽。頭版是港口那面螢幕的照片，整面都是「延後」。", war: "開戰。晚報的頭版有一大塊是空的，編輯說，寫什麼都來不及。" },
  china: { block: "「海上綜合執法管控」的公告登在頭版。國外的報紙只用兩個字：封鎖。", war: "開打的第一天，頭版登的是公告，沒有照片。外電登的全是照片。" },
};

/** 圍了、打了一季以後，每一季的頭條先說的那一則：照順序說，說完為止；第二次圍、第二次打，從後面接著說。
 *  truce：停火以後的四季；停火那一季就說過第一則的，下一季說 after。lift：船退了、沒有打起來。 */
export const HOT_NEXT = {
  taiwan: {
    block: [
      "保險公司這個月改了三次台灣海峽的費率。船公司先問多少錢，再問安不安全。",
      "港務公司每天公布一個數字：今天進來幾艘船。看的人比看天氣的還多。",
      "超市的貨架空了兩排。經理把剩下的往前擺，遠遠看還是滿的。",
      "各國外長又開了一次視訊會。聲明多了一個字，船還在原來的地方。",
      "離島的補給船改在晚上開。碼頭的人說，白天太多人在拍。",
      "晚報把油價、菜價和天然氣存量排在同一格，每一個都跟昨天比。",
    ],
    war: [
      "報紙剩下四頁。停電表印在頭版，有人剪下來，貼在冰箱上。",
      "分類廣告只剩一種：尋人。編輯把字放大，照片縮小，才排得下。",
      "各國的聲明排成一欄，一國一行。編輯說，寫得最長的，不一定會來。",
      "捐血的隊伍排過馬路。紅綠燈沒有電，有人自己站出來指揮。",
      "外國記者問一位路人怕不怕。路人說，怕，但是三點要去接小孩。",
      "證券交易所停了一陣子又開，第一天只交易兩個小時。漲最多的，是做發電機的。",
      "廣播每天早上念一次名單。念完，主持人停十秒，才說天氣。",
      "郵局說，慢一點，但是都會到。窗口前面的人，手上拿的都是同一種信封。",
    ],
    truce: [
      "停火。頭版只有這兩個字，字很大，沒有人敢在後面加驚嘆號。",
      "停火滿半年。港口那面螢幕上，「準時」又出現了，只有一行。",
      "停電表從頭版拿掉了。很多人家的冰箱上，還留著一塊比較白的地方。",
      "尋人的廣告從一整頁變成半頁，又變成一格。今天那一格，還是有人在看。",
    ],
    after: "停火以後，報紙從四頁加回八頁。多出來的那四頁，有三頁是名單。",
    lift: "船退了。港口的螢幕還來不及改，碼頭的工人先看到了海。",
  },
  china: {
    block: [
      "國外的保險公司把整片海塗成同一個顏色。我們自己的船，也在那個顏色裡。",
      "執法管控的公告每個月登一次。字都一樣，只換日期。",
      "外電算了一筆帳：攔下一艘船，要花三艘船的油。國內的報紙沒有登這一段。",
      "出口展的攤位空了三成。主辦單位把走道加寬，叫做「更舒適的動線」。",
      "各國的聲明一天一份。發言人說「已經注意到了」，今天說了四次。",
      "沿海的漁船收到通知，休漁期提前開始。通知上沒有寫哪一天結束。",
    ],
    war: [
      "每一家報紙的頭版都一樣：同一則消息，放在同一個位置。",
      "外電登了衛星照片。國內的報紙登了一張夕陽，底下寫：海峽平靜。",
      "加油站的隊伍上了外電。國內的報導說，這是大家「自覺節約」。",
      "證券報的頭版寫著「信心」，一共寫了九次。同一天，開盤的時間往後延。",
      "幾個國家凍結了我們在外面的錢。銀行說影響有限，然後把營業時間改短。",
      "一張母親的照片傳了四個小時才不見。看過的人，都說沒有看過。",
      "各省的慰問信印得很整齊，抬頭留了一格空白，等著填名字。",
      "社論說「時間在我們這邊」。同一版的下面，是各區停電的時間表。",
    ],
    truce: [
      "停火。公告只有三行，沒有一個字說輸贏。有人數過。",
      "回來的船靠了岸。布條上寫「凱旋」，碼頭上的人，大多在找人。",
      "停火快滿一年。外電登的是兩岸渡輪的時刻表，國內的報紙登的是一座新橋。",
      "紀念碑選在海邊。碑上要刻什麼字，開了四次會，還沒有定。",
    ],
    after: "停火以後，晚間新聞把「前線」改回「沿海」。主播念錯一次，沒有更正。",
    lift: "「管控」結束了。公告說任務完成，國外的報紙第一行寫的是：船走了。",
  },
};

export const TIMELINE = [
  { year: 2027, quarter: 3, headline: "8 月 1 日是解放軍建軍一百年，各國都在看北京怎麼過這一天。", hot: "8 月 1 日是解放軍建軍一百年。北京取消了大部分的慶祝，只留一場紀念會。", verify: true },
  { year: 2027, quarter: 4, headline: "中共二十一大在北京召開，決定未來五年由誰坐在最前面那一排。", verify: true },
  { year: 2028, quarter: 1, headline: "台灣 1 月投票選總統與立委，新立委 2 月 1 日就職。", hot: "台灣 1 月投票選總統與立委。投開票所門口多貼了一張紙，寫著最近的避難處。", verify: true },
  { year: 2028, quarter: 2, headline: "5 月 20 日，台灣總統就職。演說裡的每一個字，對岸都會數一遍。", hot: "5 月 20 日，台灣總統就職。典禮改在室內，沒有請外賓。", verify: true },
  { year: 2028, quarter: 3, headline: "日本參議院改選，台灣海峽成了街頭演說的題目。", hot: "日本參議院改選，街頭演說只有一個題目：台灣海峽。", verify: true },
  { year: 2028, quarter: 4, headline: "11 月，美國總統大選投票。候選人都被問到：會不會保衛台灣？", hot: "11 月，美國總統大選投票。最後一場辯論只剩一個題目：台灣海峽。", verify: true },
  { year: 2029, quarter: 1, headline: "1 月 20 日，美國總統就職。盟友都在等第一通電話打給誰。", verify: true },
  { year: 2030, quarter: 4, headline: "美國期中選舉，國會重新排座位，軍售的審查也跟著重排。", verify: true },
  { year: 2030, quarter: 4, headline: "台灣縣市長選舉，路平、停車和房價，排在兩岸前面。", truce: "台灣縣市長選舉。每一場政見會問的都一樣：哪一條路先修，哪一間學校先蓋。", hot: "台灣縣市長選舉照常投票，有三個縣把投開票所改到地下室。", verify: true },
  { year: 2031, quarter: 1, headline: "中國公布第十六個五年規劃。「安全」和「發展」哪一個在前面，各國的記者先翻那一頁。", verify: true },
  { year: 2031, quarter: 3, headline: "日本參議院改選，物價和防衛費印在同一張選舉公報上。", hot: "日本參議院改選，候選人都被問同一題：離島的人什麼時候可以回家。", verify: true },
  { year: 2032, quarter: 1, headline: "台灣 1 月投票選總統與立委，最後一場辯論的題目是國防預算和房租。", hot: "台灣 1 月投票選總統與立委。最後一場辯論在地下的攝影棚錄影，中間停了兩次電。", verify: true },
  { year: 2032, quarter: 2, headline: "5 月 20 日，台灣總統就職。各國代表團的名單，比演說先公布。", hot: "5 月 20 日，台灣總統就職。演說只有六分鐘，沒有煙火。", verify: true },
  { year: 2032, quarter: 4, headline: "中共二十二大在北京召開，距離 2035 年的目標只剩三年。", verify: true },
  { year: 2032, quarter: 4, headline: "11 月，美國總統大選投票。開票那一晚，東京和台北都沒有睡。", verify: true },
  { year: 2033, quarter: 1, headline: "1 月 20 日，美國總統就職。先談關稅還是先談軍售，要看第一週的行程。", hot: "1 月 20 日，美國總統就職。桌上第一份文件的封面，寫著台灣海峽。", verify: true },
  { year: 2034, quarter: 3, headline: "日本參議院改選，有一半的選票是提前投的。", verify: true },
  { year: 2034, quarter: 4, headline: "美國期中選舉，對外援助的預算又被一條一條翻出來看。", verify: true },
  { year: 2034, quarter: 4, headline: "台灣縣市長選舉，好幾個縣的候選人都在講同一件事：誰來照顧老人。", hot: "台灣縣市長選舉，候選人的傳單背面，印的是避難地圖。", verify: true },
  { year: 2035, quarter: 1, headline: "2035 年到了。這是北京寫在文件裡的目標年，記者會上的第一題都一樣。", verify: true },
  { year: 2036, quarter: 1, headline: "台灣 1 月投票選總統與立委。這一次的首投族，上小學時正好遇到疫情。", hot: "台灣 1 月投票選總統與立委。排隊的人裡，有一半揹著背包。", verify: true },
  { year: 2036, quarter: 2, headline: "5 月 20 日，台灣總統就職。典禮上手語翻譯的那一段，是全場最安靜的一段。", hot: "5 月 20 日，台灣總統就職。各國的代表團用視訊出席。", verify: true },
  { year: 2036, quarter: 4, headline: "11 月，美國總統大選投票。最後一場辯論沒有人提到台灣，台北反而睡不著。", hot: "11 月，美國總統大選投票。最後一場辯論，台灣海峽就談了四十分鐘。", verify: true },
  { year: 2037, quarter: 1, headline: "1 月 20 日，美國總統就職。各國重新查了一遍：上一任答應過什麼。", verify: true },
  { year: 2037, quarter: 3, headline: "8 月 1 日，解放軍建軍 110 年，北京舉行紀念大會。", hot: "8 月 1 日，解放軍建軍 110 年。紀念大會照開，前面兩排留給家屬。", verify: true },
  { year: 2037, quarter: 3, headline: "日本參議院改選，南方離島的題目是航線和醫生。", hot: "日本參議院改選，南方離島的人在九州的體育館投票。", verify: true },
  { year: 2037, quarter: 4, headline: "中共二十三大在北京召開。2035 年已經過了，牆上的下一個年份是 2049。", verify: true },
  { year: 2038, quarter: 2, headline: "中國第一批獨生子女快要六十歲，他們的爸媽八十幾歲。長照的床位要排到後年。", hot: "中國第一批獨生子女快要六十歲。軍屬名冊的那一欄，很多人只寫得出一個名字。", verify: true },
  { year: 2038, quarter: 4, headline: "美國期中選舉和台灣縣市長選舉，在同一個月投票。", verify: true },
  { year: 2040, quarter: 1, headline: "台灣 1 月投票選總統與立委，最年輕的選民出生在 2020 年 1 月。", verify: true },
  { year: 2040, quarter: 2, headline: "5 月 20 日，台灣總統就職。", verify: true },
  { year: 2040, quarter: 3, headline: "日本參議院改選，選民裡每十個人就有四個超過六十五歲。", verify: true },
  { year: 2040, quarter: 4, headline: "11 月，美國總統大選投票。", verify: true },
];

export const ARCS = [
  { id: "energy_security", title: "天然氣還有幾天", countries: ["taiwan"], start: { year: 2027, quarter: 1 }, scenes: [
    { headline: "四月一場風浪把兩艘天然氣船擋在外海，存量剩九天，政府請工廠錯開用電。", effects: { stability: -2, tension: 1 } },
    { headline: "要不要再用核電，朝野各辦了一場公聽會，同一位學者兩邊都去了。", effects: { approval: -2, legitimacy: -1 } },
    { headline: "電價調漲。小吃店關掉一排燈，菜單也換了一張。", effects: { gdp: -1, approval: -3 } },
    { headline: "變電所蓋不下去。三個里的里長都說：贊成，但是不要蓋在這裡。", effects: { budget: -2, stability: -1 } },
    { headline: "能源設施演練搶修，從斷電到恢復花了四個小時，對岸的媒體也在計時。", effects: { readiness: 2, tension: 2 } },
  ] },
  { id: "chip_controls", title: "晶片的出口許可", countries: ["taiwan", "china"], start: { year: 2027, quarter: 3 }, scenes: [
    { headline: "美國再收緊晶片設備的出口許可，連維修的工程師都要申請。", effects: { trade: -3, "relations.china": -2 } },
    { headline: "中國對幾種稀土和金屬改採逐案審批，工廠開始算庫存還有幾個星期。", effects: { trade: -3, "relations.taiwan": -2 } },
    { headline: "供應商跟著客戶搬到國外，留下來的廠房改成了倉庫。", effects: { gdp: -2, stability: -1 } },
    { headline: "通訊和充電的規格分成兩套，做外銷的小廠要開兩條線。", effects: { trade: -2, "relations.usa": -1 } },
    { headline: "一批晶片在轉運港被查扣，收件的公司三個月前才成立。", effects: { tension: 3, readiness: -2 } },
  ] },
  { id: "local_gridlock", title: "縣市和中央", countries: ["taiwan"], start: { year: 2031, quarter: 1 }, scenes: [
    { headline: "縣市議會換了多數，市長的預算案在程序委員會躺了六個星期。", effects: { stability: -2, approval: -1 } },
    { headline: "中央要蓋的污水廠，地方說環評沒有過；地方要蓋的體育館，中央說沒有錢。", effects: { budget: -2, legitimacy: -1 } },
    { headline: "分配給地方的錢怎麼算，吵了一整季，有兩個縣先向銀行借薪水。", effects: { gdp: -1, stability: -2 } },
    { headline: "營養午餐的補助晚了三個月，學校先跟廠商賒帳。", effects: { approval: -3, legitimacy: -2 } },
    { headline: "中央直接派工開挖，地方首長帶人站在怪手前面，兩邊都開了直播。", effects: { stability: -3, legitimacy: -2 } },
  ] },
  { id: "exchange_grayzone", title: "海面上的小事", countries: ["taiwan", "china"], start: { year: 2028, quarter: 1 }, scenes: [
    { headline: "海巡驅離越界的漁船，兩邊的船舷擦了一下。兩邊都說，是對方靠過來的。", effects: { tension: 3, "relations.china": -2 } },
    { headline: "一個交流團臨時取消，飯店的早餐已經照四十個人準備了。", effects: { "relations.china": -1, stability: -1 } },
    { headline: "一條海底電纜斷了，離島的提款機停了三天，修纜船還在別的海上。", effects: { readiness: -2, tension: 2 } },
    { headline: "一段假影片傳了一個早上，闢謠的公告慢了兩個小時。看的人都信了一半。", effects: { stability: -3, approval: -2 } },
    { headline: "繞著離島走的公務船一天比一天多，漁會把出海的時間改了兩次。", effects: { tension: 4, "relations.china": -3 } },
  ] },
  { id: "defense_budget", title: "國防的帳單", countries: ["taiwan"], start: { year: 2029, quarter: 2 }, scenes: [
    { headline: "立委提出國防特別條例，封面寫八年。第一個問題是：錢從哪裡來？", effects: { budget: 2, tension: 2 } },
    { headline: "審計報告說，買了的東西有三成還沒有到，倉庫倒是先蓋好了。", effects: { readiness: -2, approval: -2 } },
    { headline: "立法院卡住幾個大項，先放行彈藥和無人機的錢。", effects: { budget: 3, stability: -1 } },
    { headline: "長照和飛彈排在同一張預算表上，兩邊的家屬都到立法院門口。", effects: { approval: -2, legitimacy: -1 } },
    { headline: "國防部公布交貨的時間表，第一批排在明年春天。", effects: { readiness: 3, tension: 2 } },
  ] },
  { id: "us_commitment", title: "美國說的話", countries: ["taiwan"], start: { year: 2030, quarter: 1 }, scenes: [
    { headline: "美國參議院的聽證會上有人問：台灣自己出了多少？會場安靜了幾秒。", effects: { "relations.usa": -2, tension: 2 } },
    { headline: "軍售的審查排到明年，飛彈的生產線先接了別人的訂單。", effects: { readiness: -3, "relations.usa": -1 } },
    { headline: "白宮發了一份澄清，比原來那句話長四倍，各國都在比對少了哪些字。", effects: { "relations.usa": 2, stability: -1 } },
    { headline: "美國刪了一筆軍事融資，台灣買的東西要先付現金。", effects: { "relations.usa": -2, budget: -1 } },
    { headline: "美國檢討海外駐軍，沖繩有個單位要搬到關島，搬家的日期還沒有定。", effects: { tension: 3, "relations.usa": -2 } },
  ] },
  { id: "local_debt", title: "地方的借條", countries: ["china"], start: { year: 2027, quarter: 2 }, scenes: [
    { headline: "六個省在同一個星期發債，利率一個比一個高。", effects: { budget: -3, stability: -2 } },
    { headline: "縣城的公車停了兩條線。修路的機器停在路中間，上面曬著被子。", effects: { gdp: -2, stability: -1 } },
    { headline: "財政部要各地列出藏起來的債。有一個縣交了兩本，其中一本標著「參考」。", effects: { budget: -2, approval: -1 } },
    { headline: "兩家村鎮銀行併進省裡的銀行，門口排了一個早上的隊，保安在發礦泉水。", effects: { stability: -3, gdp: -2 } },
    { headline: "化債的錢撥下去，先還了舊債的利息，老師的薪水排在下一批。", effects: { stability: -2, budget: -2 } },
  ] },
  { id: "youth_jobs", title: "年輕人的工作", countries: ["china"], start: { year: 2029, quarter: 4 }, scenes: [
    { headline: "應屆畢業生又創新高，校園徵才的攤位比去年少了三成。", effects: { stability: -2, approval: -2 } },
    { headline: "地方開了八百個替人工智慧貼標籤的工作，月薪比送外賣少一千塊。", effects: { gdp: 1, approval: 1, budget: -2 } },
    { headline: "一則「全職兒女」的貼文，一個晚上被看了兩億次，第二天搜不到了。", effects: { stability: -3, approval: -2 } },
    { headline: "企業認領見習名額。報到第三天就有人問：見習算不算年資？", effects: { gdp: -1, approval: -1 } },
    { headline: "公務員考試又多了四十萬人報名，最熱門的職位是看水庫。", effects: { stability: -3, approval: -3 } },
  ] },
];
