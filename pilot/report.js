// Summarize only recorded first attempts. A partially completed study day
// counts in the schedule but its unattempted prompts are not failures.
const pilotQuestions = {
  start: ["첫 학습을 시작하기 쉬웠나요?", "쉬웠어요", "헷갈렸어요", "도움이 필요했어요"],
  load: ["복습 분량은 어땠나요?", "적었어요", "적당했어요", "많았어요"],
  obstacle: ["가장 많이 막힌 부분은 무엇인가요?", "뜻 구분", "철자", "관사", "기억", "기타", "없어요"],
  growth: ["기억 정착 수가 실제 느낌과 비슷한가요?", "더 적게 느껴져요", "비슷해요", "더 많이 느껴져요"],
  continue: ["다음 과정도 이어가고 싶나요?", "네", "아직 모르겠어요", "아니요"],
};

function pilotCheckIn(dayNumber) {
  if (dayNumber === 1) return ["start"];
  if (dayNumber === 14) return ["growth", "continue"];
  if ([4, 8, 12].includes(dayNumber)) return ["load", "obstacle"];
  return [];
}

function pilotReport(course, history, readResponse = () => null) {
  const sessions = history.slice(0, 14);
  const firstTry = { correct: 0, total: 0 };
  const nextDay = { correct: 0, total: 0 };
  const days = sessions.map((session, i) => {
    const previous = sessions[i - 1];
    const yesterday = previous?.day === session.day - 1 ? previous : null;
    function tally(ids) {
      const attempted = ids.filter(id => session.attempts[id]);
      return { correct: attempted.filter(id => session.attempts[id].correct).length, total: attempted.length };
    }
    const first = tally([...session.fresh, ...session.review]);
    const repeated = tally(session.review.filter(id => yesterday?.fresh.includes(id) && yesterday.attempts[id]));
    firstTry.correct += first.correct;
    firstTry.total += first.total;
    nextDay.correct += repeated.correct;
    nextDay.total += repeated.total;
    const responses = {};
    for (const name of pilotCheckIn(i + 1)) {
      const answer = readResponse(session.day, name);
      if (pilotQuestions[name].slice(1).includes(answer)) responses[name] = answer;
    }
    return {
      number: i + 1,
      date: new Date(session.day * 86400000).toISOString().slice(0, 10),
      finished: session.finished,
      firstTry: first, review: tally(session.review), nextDay: repeated,
      retained: courseStats(course, sessions, session.day).retained,
      responses,
    };
  });
  return { course: course.course.id, version: course.course.version, firstTry, nextDay, days };
}
