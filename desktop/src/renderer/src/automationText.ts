// 설정 > 자동화 화면 문구 (ko/en/zh). i18n.ts 의 표에 합쳐진다.
// 영어 원문은 League Akari(MIT, Copyright (c) 2026 Hanxven) automation.yaml 을 바탕으로 했다.
type Dict = Record<string, string>

const ko: Dict = {
  'automation.group.gameflow': '게임 흐름',

  'automation.playAgain': '다시 하기 자동',
  'automation.playAgainDesc': '게임이 끝나면 자동으로 로비로 돌아갑니다. 칭찬 투표 화면을 넘기려면 자동 칭찬도 켜세요.',
  'automation.honor': '자동 칭찬',
  'automation.honorDesc': '게임이 끝나면 칭찬 투표를 자동으로 마칩니다.',
  'automation.honorStrategy': '칭찬 대상',
  'automation.honorStrategyDesc': '누구에게 칭찬을 줄지 고릅니다.',
  'automation.honor.prefer-lobby-member': '같이 큐 돌린 사람 먼저, 남으면 다른 아군',
  'automation.honor.only-lobby-member': '같이 큐 돌린 사람만',
  'automation.honor.all-member': '아군 전체에서 무작위',
  'automation.honor.all-member-including-opponent': '상대 팀까지 전체에서 무작위',
  'automation.honor.opt-out': '아무도 칭찬하지 않고 넘기기',



}

const en: Dict = {
  'automation.group.gameflow': 'Gameflow',

  'automation.playAgain': 'Auto play again',
  'automation.playAgainDesc': 'Return to the lobby automatically after a game. Turn on auto honor to get past the honor vote.',
  'automation.honor': 'Auto honor',
  'automation.honorDesc': 'Finish the honor vote automatically after a game.',
  'automation.honorStrategy': 'Honor targets',
  'automation.honorStrategyDesc': 'Choose who receives your honors.',
  'automation.honor.prefer-lobby-member': 'Party members first, then other teammates',
  'automation.honor.only-lobby-member': 'Party members only',
  'automation.honor.all-member': 'Random teammates',
  'automation.honor.all-member-including-opponent': 'Random players, opponents included',
  'automation.honor.opt-out': 'Skip without honoring anyone',



}

const zh: Dict = {
  'automation.group.gameflow': '游戏流程',

  'automation.playAgain': '自动再来一局',
  'automation.playAgainDesc': '对局结束后自动返回房间。若要跳过点赞环节，请同时开启自动点赞。',
  'automation.honor': '自动点赞',
  'automation.honorDesc': '对局结束后自动完成点赞投票。',
  'automation.honorStrategy': '点赞对象',
  'automation.honorStrategyDesc': '选择把赞给谁。',
  'automation.honor.prefer-lobby-member': '优先组队队友，剩余给其他队友',
  'automation.honor.only-lobby-member': '仅组队队友',
  'automation.honor.all-member': '随机所有队友',
  'automation.honor.all-member-including-opponent': '随机所有玩家（含对手）',
  'automation.honor.opt-out': '不点赞直接跳过',



}

export const AUTOMATION_TEXT: Record<'ko' | 'en' | 'zh', Dict> = { ko, en, zh }
