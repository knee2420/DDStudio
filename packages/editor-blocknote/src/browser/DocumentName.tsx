import { linkText, type DocumentLink } from '../common/documentLink';

/** 다른 문서를 보여 주는 블록을 다른 프로그램에 붙이면 문서 이름만 남는다 */
export const DocumentName = ({ block }: { block: { props: DocumentLink } }) => <p>{linkText(block.props)}</p>;
