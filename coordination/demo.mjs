// Entirely synthetic. Event references do not point to live PRs or decisions.
export const clock = Date.parse('2026-01-05T12:00:00Z');
export const h1 = 'a'.repeat(40), h2 = 'b'.repeat(40), h3 = 'c'.repeat(40);
export const event = (hour, ...fields) =>
  [new Date(clock + hour * 3600000).toISOString().replace('.000',''), ...fields];
export const claim = event(-10, 'claim', 'C3');
export const saved = event(-9, 'save', 'A2', h1);
export const submitted = event(-8,'submit','A2',h1,101,'tests-and-privacy-pass',502);
export const reviewed = event(-7,'approve','A9',h1);

export function issue(number, overrides = {}, state = 'open') {
  return {number, state, body: JSON.stringify({
    key: 'mock-' + number, owner:'A2', reviewer:'A9', paths:['synthetic/recognition'],
    needs:[], events:[], ...overrides,
  })};
}

export const demo = [
  issue(1, {key:'mock-interface', owner:'A1', reviewer:'A6', paths:['synthetic/types'],
    events:[event(-20,'claim','C3'), event(-19,'save','A1',h2),
      event(-18,'submit','A1',h2,100,'tests-and-privacy-pass',500),
      event(-17,'approve','A6',h2), event(-16,'merged','A1',h2,h3,501)]}, 'closed'),
  issue(2, {key:'mock-recognition', needs:[1], events:[claim,saved,submitted]}),
  issue(3, {key:'mock-integration', owner:'A5', paths:['synthetic/join'], needs:[2]}),
  issue(4, {key:'mock-layout', owner:'A10', paths:['synthetic/recognition/layout']}),
  issue(5, {key:'mock-exam-test', owner:'A4', reviewer:'A6', paths:['synthetic/study'], needs:[1]}),
  issue(6, {key:'mock-scope', owner:'C1', paths:['synthetic/extra'],
    events:[claim,event(-8,'escalate','C3','scope')]}),
  issue(7, {key:'mock-fixture', owner:'A8', paths:['synthetic/fixture'],
    events:[event(-60,'claim','C3'),event(-59,'save','A8',h3)]}),
  issue(8, {key:'mock-speed', owner:'A7', paths:['synthetic/speed'],
    events:[claim,event(-9,'save','A7',h1),event(-8,'fail','A7',h1),
      event(-7,'retry','A7',h2),event(-6,'fail','A7',h2)]}),
];
