// 출구 "./react" : 검토, 충돌 해결, 체크포인트 화면. 엔진만 쓰는 쪽은 "."을 쓴다
export { CheckpointTimeline, type CheckpointTimelineProps } from './ui/CheckpointTimeline';
export { ConflictView, type ConflictViewProps } from './ui/ConflictView';
export { MergeView, type MergeViewProps } from './ui/MergeView';
export { ReviewView, type ReviewViewProps } from './ui/ReviewView';
export { changeMarks, type ChangeMark } from './ui/changeMarks';
export type { Language } from './ui/messages';
// 앱이 형식을 더할 때 화면을 만드는 부품
export { ChangeCard, DecisionButtons } from './ui/ChangeCard';
export type { FormatView } from './ui/formatView';
export { InlineText } from './ui/InlineText';
export { useReview } from './ui/reviewContext';
export { SourceBody } from './ui/SourceBody';
