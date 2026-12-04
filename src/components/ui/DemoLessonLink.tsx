const lessons: Readonly<Record<string, string>> = {
  'usr-ae3ec848-d50b-45e6-9b44-e871a1c0d3ab': 'https://docs.python.org/3/tutorial/',
  'usr-4fcf10c5-1e5e-4ef8-aeec-412d6ce3baae': 'https://help.figma.com/hc/en-us/categories/360002051613-Get-started',
  'usr-04a74883-f2a5-41f7-ac5c-334b53450087': 'https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Scripting',
  'usr-54e8ba8a-9340-49d0-a79e-0b29a70f986b': 'https://www.toastmasters.org/resources/public-speaking-tips',
};

export function hasDemoLesson(userId: string): boolean {
  return Object.hasOwn(lessons, userId);
}

export function DemoLessonLink({ userId }: { userId: string }) {
  if (!hasDemoLesson(userId)) return null;
  return (
    <a
      href={lessons[userId]}
      target="_blank"
      rel="noopener noreferrer"
      className="tb-explore-primary inline-flex px-3 py-2 text-xs font-semibold"
    >
      Open practice lesson <span className="ml-1" aria-hidden="true">↗</span>
    </a>
  );
}
