export type HunkRange = { oldStart: number; oldLength: number; newStart: number; newLength: number }

export type HunkRow = { left: string | undefined; right: string | undefined }

const hunkHeaderPattern = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/

const rangeLength = (digits: string | undefined) => (digits === undefined ? 1 : Number(digits))

export const parseHunkHeader = (text: string): HunkRange | undefined => {
  const match = hunkHeaderPattern.exec(text.trim())
  return match?.[1] === undefined || match[3] === undefined
    ? undefined
    : {
        oldStart: Number(match[1]),
        oldLength: rangeLength(match[2]),
        newStart: Number(match[3]),
        newLength: rangeLength(match[4]),
      }
}

export const formatHunkHeader = ({ oldStart, oldLength, newStart, newLength }: HunkRange) =>
  `@@ -${String(oldStart)},${String(oldLength)} +${String(newStart)},${String(newLength)} @@`
