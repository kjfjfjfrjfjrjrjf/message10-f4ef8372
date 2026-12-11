import type { UiLanguage } from "./ui-preferences";

export type CallTranslationKey =
  | "backgroundBlur"
  | "backgroundBlurOn"
  | "backgroundBlurOff"
  | "backgroundBlurStrength"
  | "backgroundBlurHint"
  | "backgroundBlurStartError"
  | "backgroundBlurStopError"
  | "backgroundBlurStrengthError"
  | "exposureCorrection"
  | "exposureHint"
  | "exposureError"
  | "hdrStyle"
  | "hdrHint"
  | "callSettings"
  | "callSettingsDescription"
  | "camera"
  | "selectCamera"
  | "microphone"
  | "speaker";

type CallTranslations = Record<CallTranslationKey, string>;

const english: CallTranslations = {
  backgroundBlur: "Background blur",
  backgroundBlurOn: "Turn on background blur",
  backgroundBlurOff: "Turn off background blur",
  backgroundBlurStrength: "Background blur strength",
  backgroundBlurHint: 'Turn on "Background blur" in the call controls first.',
  backgroundBlurStartError: "Background blur is not available in this browser or device",
  backgroundBlurStopError: "Could not disable background blur",
  backgroundBlurStrengthError: "Could not change background blur strength",
  exposureCorrection: "Exposure correction (highlight reduction)",
  exposureHint:
    "Move left to reduce clipped highlights from bright lights or windows. Supported cameras only.",
  exposureError: "Could not change exposure correction",
  hdrStyle: "HDR capture (device-supported)",
  hdrHint:
    "Requests hardware HDR when the camera advertises it. Otherwise, exposure and preview correction are used; this is not true HDR capture.",
  callSettings: "Call settings",
  callSettingsDescription: "Choose the camera, microphone, and speaker used for the call.",
  camera: "Camera",
  selectCamera: "Select a camera",
  microphone: "Microphone",
  speaker: "Speaker",
};

const japanese: CallTranslations = {
  backgroundBlur: "背景ぼかし",
  backgroundBlurOn: "背景ぼかしをオン",
  backgroundBlurOff: "背景ぼかしをオフ",
  backgroundBlurStrength: "背景ぼかしの強度",
  backgroundBlurHint: "先に通話画面の「背景ぼかし」をオンにしてください。",
  backgroundBlurStartError:
    "背景ぼかしを開始できません。このブラウザーまたは端末では利用できません",
  backgroundBlurStopError: "背景ぼかしを解除できませんでした",
  backgroundBlurStrengthError: "背景ぼかしの強度を変更できませんでした",
  exposureCorrection: "露出補正（白飛び抑制）",
  exposureHint: "左へ動かすほど明るい照明や窓の白飛びを抑えます。対応カメラのみ有効です。",
  exposureError: "露出補正を変更できませんでした",
  hdrStyle: "HDR撮影（端末対応時）",
  hdrHint:
    "カメラが対応している場合は実HDR撮影を要求します。非対応時は露出補正とプレビュー補正へフォールバックします。",
  callSettings: "通話設定",
  callSettingsDescription: "通話で使用するカメラ・マイク・スピーカーを選択します。",
  camera: "カメラ",
  selectCamera: "カメラを選択",
  microphone: "マイク",
  speaker: "スピーカー",
};

const spanish: CallTranslations = {
  ...english,
  backgroundBlur: "Desenfoque del fondo",
  backgroundBlurOn: "Activar desenfoque del fondo",
  backgroundBlurOff: "Desactivar desenfoque del fondo",
  backgroundBlurStrength: "Intensidad del desenfoque del fondo",
  backgroundBlurHint: "Activa primero el desenfoque del fondo en los controles de llamada.",
  exposureCorrection: "Corrección de exposición (reducir zonas quemadas)",
  exposureHint: "Mueve a la izquierda para reducir las zonas quemadas. Solo cámaras compatibles.",
  hdrStyle: "Corrección estilo HDR",
  callSettings: "Configuración de llamada",
  callSettingsDescription: "Elige la cámara, el micrófono y el altavoz de la llamada.",
  camera: "Cámara",
  selectCamera: "Seleccionar cámara",
  microphone: "Micrófono",
  speaker: "Altavoz",
};

const french: CallTranslations = {
  ...english,
  backgroundBlur: "Flou d’arrière-plan",
  backgroundBlurOn: "Activer le flou d’arrière-plan",
  backgroundBlurOff: "Désactiver le flou d’arrière-plan",
  backgroundBlurStrength: "Intensité du flou d’arrière-plan",
  backgroundBlurHint: "Activez d’abord le flou d’arrière-plan dans les commandes d’appel.",
  exposureCorrection: "Correction d’exposition (réduction des hautes lumières)",
  exposureHint:
    "Déplacez vers la gauche pour réduire les hautes lumières. Caméras compatibles uniquement.",
  hdrStyle: "Correction de style HDR",
  callSettings: "Paramètres de l’appel",
  callSettingsDescription: "Choisissez la caméra, le microphone et le haut-parleur de l’appel.",
  camera: "Caméra",
  selectCamera: "Choisir une caméra",
  microphone: "Microphone",
  speaker: "Haut-parleur",
};

const german: CallTranslations = {
  ...english,
  backgroundBlur: "Hintergrundunschärfe",
  backgroundBlurOn: "Hintergrundunschärfe einschalten",
  backgroundBlurOff: "Hintergrundunschärfe ausschalten",
  backgroundBlurStrength: "Stärke der Hintergrundunschärfe",
  backgroundBlurHint: "Aktiviere zuerst die Hintergrundunschärfe in den Anrufsteuerungen.",
  exposureCorrection: "Belichtungskorrektur (Überstrahlung reduzieren)",
  exposureHint: "Nach links bewegen, um Überstrahlung zu reduzieren. Nur unterstützte Kameras.",
  hdrStyle: "HDR-ähnliche Korrektur",
  callSettings: "Anrufeinstellungen",
  callSettingsDescription: "Wähle Kamera, Mikrofon und Lautsprecher für den Anruf.",
  camera: "Kamera",
  selectCamera: "Kamera auswählen",
  microphone: "Mikrofon",
  speaker: "Lautsprecher",
};

const simplifiedChinese: CallTranslations = {
  ...english,
  backgroundBlur: "背景虚化",
  backgroundBlurOn: "开启背景虚化",
  backgroundBlurOff: "关闭背景虚化",
  backgroundBlurStrength: "背景虚化强度",
  backgroundBlurHint: "请先在通话控制中开启背景虚化。",
  exposureCorrection: "曝光补偿（减少过曝）",
  exposureHint: "向左移动可减少高光过曝。仅支持的摄像头有效。",
  hdrStyle: "HDR 风格校正",
  callSettings: "通话设置",
  callSettingsDescription: "选择通话使用的摄像头、麦克风和扬声器。",
  camera: "摄像头",
  selectCamera: "选择摄像头",
  microphone: "麦克风",
  speaker: "扬声器",
};

const korean: CallTranslations = {
  ...english,
  backgroundBlur: "배경 흐림",
  backgroundBlurOn: "배경 흐림 켜기",
  backgroundBlurOff: "배경 흐림 끄기",
  backgroundBlurStrength: "배경 흐림 강도",
  backgroundBlurHint: "먼저 통화 제어에서 배경 흐림을 켜세요.",
  exposureCorrection: "노출 보정(하이라이트 감소)",
  exposureHint:
    "왼쪽으로 이동하면 밝은 영역의 과다 노출을 줄입니다. 지원되는 카메라에서만 작동합니다.",
  hdrStyle: "HDR 스타일 보정",
  callSettings: "통화 설정",
  callSettingsDescription: "통화에 사용할 카메라, 마이크 및 스피커를 선택하세요.",
  camera: "카메라",
  selectCamera: "카메라 선택",
  microphone: "마이크",
  speaker: "스피커",
};

const portuguese: CallTranslations = {
  ...english,
  backgroundBlur: "Desfoque do fundo",
  backgroundBlurOn: "Ativar desfoque do fundo",
  backgroundBlurOff: "Desativar desfoque do fundo",
  backgroundBlurStrength: "Intensidade do desfoque do fundo",
  backgroundBlurHint: "Ative primeiro o desfoque do fundo nos controles da chamada.",
  exposureCorrection: "Correção de exposição (redução de áreas estouradas)",
  exposureHint: "Mova para a esquerda para reduzir áreas estouradas. Apenas câmeras compatíveis.",
  hdrStyle: "Correção no estilo HDR",
  callSettings: "Configurações da chamada",
  callSettingsDescription: "Escolha a câmera, o microfone e o alto-falante da chamada.",
  camera: "Câmera",
  selectCamera: "Selecionar câmera",
  microphone: "Microfone",
  speaker: "Alto-falante",
};

const russian: CallTranslations = {
  ...english,
  backgroundBlur: "Размытие фона",
  backgroundBlurOn: "Включить размытие фона",
  backgroundBlurOff: "Выключить размытие фона",
  backgroundBlurStrength: "Интенсивность размытия фона",
  backgroundBlurHint: "Сначала включите размытие фона в элементах управления звонком.",
  exposureCorrection: "Коррекция экспозиции (уменьшение пересветов)",
  exposureHint: "Переместите влево, чтобы уменьшить пересветы. Только для совместимых камер.",
  hdrStyle: "Коррекция в стиле HDR",
  callSettings: "Настройки звонка",
  callSettingsDescription: "Выберите камеру, микрофон и динамик для звонка.",
  camera: "Камера",
  selectCamera: "Выбрать камеру",
  microphone: "Микрофон",
  speaker: "Динамик",
};

const arabic: CallTranslations = {
  ...english,
  backgroundBlur: "تمويه الخلفية",
  backgroundBlurOn: "تشغيل تمويه الخلفية",
  backgroundBlurOff: "إيقاف تمويه الخلفية",
  backgroundBlurStrength: "شدة تمويه الخلفية",
  backgroundBlurHint: "شغّل تمويه الخلفية أولاً من عناصر التحكم بالمكالمة.",
  exposureCorrection: "تصحيح التعريض (تقليل السطوع الزائد)",
  exposureHint: "حرّك إلى اليسار لتقليل السطوع الزائد. للكاميرات المدعومة فقط.",
  hdrStyle: "تصحيح بأسلوب HDR",
  callSettings: "إعدادات المكالمة",
  callSettingsDescription: "اختر الكاميرا والميكروفون ومكبر الصوت للمكالمة.",
  camera: "الكاميرا",
  selectCamera: "اختيار الكاميرا",
  microphone: "الميكروفون",
  speaker: "مكبر الصوت",
};

const resources: Partial<Record<UiLanguage, CallTranslations>> = {
  ja: japanese,
  en: english,
  es: spanish,
  fr: french,
  de: german,
  "zh-CN": simplifiedChinese,
  ko: korean,
  pt: portuguese,
  ru: russian,
  ar: arabic,
};

export function getCallTranslation(language: UiLanguage, key: CallTranslationKey): string {
  return resources[language]?.[key] ?? english[key];
}

export function getCallTranslations(language: UiLanguage): CallTranslations {
  return resources[language] ?? english;
}
