import { ensureMarkdownEngine } from '../../../../../editor/common/markdownEngine';
import './agentEditService';
import './documentTools';
import './engineMeter';

// 호스트 프로세스가 뜰 때 헤드리스 마크다운 엔진을 미리 예열한다
void ensureMarkdownEngine();
