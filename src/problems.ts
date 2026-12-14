export type Problems = { commitsUnread: boolean; unreadFiles: number; unanswered: number }

const counted = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${String(count)} ${many}`)

export const problemNote = ({ commitsUnread, unreadFiles, unanswered }: Problems) =>
  [
    ...(commitsUnread
      ? ['Limelight could not read the commits of this diff, so it read no file and asked nothing: files are only grouped by path.']
      : []),
    ...(unreadFiles > 0
      ? [`Limelight could not read ${counted(unreadFiles, 'changed file', 'changed files')}: changed parts and moved code are missing there.`]
      : []),
    ...(unanswered > 0 ? [`${counted(unanswered, 'question', 'questions')} to Jev got no answer.`] : []),
  ].join(' ')
