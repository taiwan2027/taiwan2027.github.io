// 初始國家資料（抽象化數值，0–100）。
// 單位位置以經緯度（lon 東經、lat 北緯）表示，由 src/ui/map.js 依投影定位。
// 之後擬真化時，這裡會改成依真實統計校準的資料檔。
export const COUNTRIES = {
  taiwan: {
    name: "台灣", gdp: 72, budget: 58, stability: 68, approval: 56, legitimacy: 72, trade: 76, readiness: 61,
    relations: { china: 28, usa: 78, japan: 72 },
    units: [
      { id: "A1", name: "陸軍防衛群", type: "陸軍", strength: 72, morale: 74, readiness: 68, task: "區域防衛", lon: 120.68, lat: 24.15 },
      { id: "N1", name: "海上巡防編隊", type: "海軍", strength: 64, morale: 78, readiness: 72, task: "海域巡護", lon: 119.57, lat: 23.57 },
      { id: "F1", name: "空防聯隊", type: "空軍", strength: 69, morale: 76, readiness: 66, task: "空域監控", lon: 120.95, lat: 24.82 },
      { id: "R1", name: "後備支援單位", type: "後備", strength: 58, morale: 68, readiness: 49, task: "待命整備", lon: 120.35, lat: 22.75 },
    ],
  },
  china: {
    name: "中國", gdp: 82, budget: 76, stability: 71, approval: 74, legitimacy: 65, trade: 83, readiness: 79,
    relations: { taiwan: 28, usa: 35, japan: 42 },
    units: [
      { id: "C1", name: "地面部隊群", type: "陸軍", strength: 88, morale: 77, readiness: 82, task: "常態訓練", lon: 118.1, lat: 26.0 },
      { id: "C2", name: "海上力量編隊", type: "海軍", strength: 84, morale: 79, readiness: 80, task: "例行巡航", lon: 116.3, lat: 23.4 },
      { id: "C3", name: "航空力量群", type: "空軍", strength: 86, morale: 76, readiness: 83, task: "戰備值勤", lon: 120.2, lat: 29.5 },
    ],
  },
  usa: {
    name: "美國", gdp: 95, budget: 88, stability: 73, approval: 52, legitimacy: 80, trade: 78, readiness: 87,
    relations: { taiwan: 78, china: 35, japan: 84 },
    units: [
      { id: "U1", name: "印太陸上支援群", type: "陸軍", strength: 78, morale: 82, readiness: 86, task: "區域輪調", lon: 121.7, lat: 18.2 },
      { id: "U2", name: "海上巡弋群", type: "海軍", strength: 91, morale: 84, readiness: 88, task: "航行任務", lon: 124.5, lat: 22.0 },
      { id: "U3", name: "空中支援群", type: "空軍", strength: 89, morale: 83, readiness: 90, task: "聯合演訓", lon: 127.77, lat: 26.35 },
    ],
  },
  japan: {
    name: "日本", gdp: 77, budget: 65, stability: 78, approval: 59, legitimacy: 82, trade: 80, readiness: 70,
    relations: { taiwan: 72, china: 42, usa: 84 },
    units: [
      { id: "J1", name: "地面自衛隊群", type: "陸軍", strength: 66, morale: 80, readiness: 70, task: "防衛整備", lon: 124.15, lat: 24.4 },
      { id: "J2", name: "海上自衛隊群", type: "海軍", strength: 81, morale: 82, readiness: 76, task: "海域監控", lon: 125.3, lat: 24.8 },
      { id: "J3", name: "航空自衛隊群", type: "空軍", strength: 78, morale: 81, readiness: 74, task: "空防值勤", lon: 127.65, lat: 26.2 },
    ],
  },
};
