const { InlineKeyboard, Keyboard } = require('grammy');
const { GROUPS_CONFIG, GRADUATED_COURSE } = require('./config');

const courseKeyboard = () => {
  const keyboard = new InlineKeyboard();
  Object.keys(GROUPS_CONFIG).forEach((course) => {
    if (course === GRADUATED_COURSE) return;
    keyboard.text(course, `course_${course}`).row();
  });
  return keyboard;
};

const groupKeyboard = (course) => {
  const keyboard = new InlineKeyboard();
  GROUPS_CONFIG[course].forEach((group) => {
    keyboard.text(group, `group_${course}_${group}`).row();
  });
  return keyboard;
};

const gradCourseKeyboard = () => {
  const keyboard = new InlineKeyboard();
  Object.keys(GROUPS_CONFIG).forEach((course) => {
    if (course === GRADUATED_COURSE) return;
    keyboard.text(`${course} курс`, `grad_course_${course}`).row();
  });
  keyboard.text('Отмена', 'grad_cancel');
  return keyboard;
};

const gradGroupKeyboard = (course) => {
  const keyboard = new InlineKeyboard();
  GROUPS_CONFIG[course].forEach((group, index) => {
    keyboard.text(group, `grad_group_${course}_${index}`).row();
  });
  keyboard.text('Отмена', 'grad_cancel');
  return keyboard;
};

const mainKeyboard = () => {
  return new Keyboard()
    .text('🗓️ Сегодня').text('🗓️ Неделя').text('🗓️ Завтра').row()
    .text('👤 Профиль').text('📊 Инфо')
    .resized()
    .persistent();
};

const RECAP_IMAGE_COUNT = 8;

function recapKeyboard(course, group, page) {
  const keyboard = new InlineKeyboard();
  const prefix = `recap:${course}:${group}:`;

  if (page === RECAP_IMAGE_COUNT) {
    return keyboard.text('В начало', `${prefix}1`);
  }

  if (page > 1) keyboard.text('Назад', `${prefix}${page - 1}`);
  keyboard.text(page === 1 ? '🎁 Распаковать' : 'Далее', `${prefix}${page + 1}`);

  return keyboard;
}

function recapPhotoOptions(course, group, page) {
  const reply_markup = recapKeyboard(course, group, page);
  if (page !== 1) return { caption: '', reply_markup };

  const gift = '🎁';
  const caption = `${gift} Для вашей группы ${group} доступен рекап!\n\n` +
    'Посмотрите, сколько раз в вашей группе посмотрели расписание, сколько раз его изменили и когда у вас было больше всего пар!';

  return {
    caption,
    caption_entities: [{
      type: 'custom_emoji',
      offset: 0,
      length: gift.length,
      custom_emoji_id: '5407132395646246517',
    }],
    reply_markup,
  };
}

module.exports = { RECAP_IMAGE_COUNT, recapPhotoOptions, courseKeyboard, groupKeyboard, gradCourseKeyboard, gradGroupKeyboard, mainKeyboard };
