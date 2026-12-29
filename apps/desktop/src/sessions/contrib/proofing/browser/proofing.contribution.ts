import './proofing.css';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerView } from '../../../../workbench/common/views';
import { PROOF_VIEW, ProofDocument } from '../common/checks';
import '../common/proofChecks';
import { ProofLayer } from './proofLayer';
import './proofingService';
import { ProofingView } from './proofingView';

registerView({ id: PROOF_VIEW, title: '검토', icon: 'review', location: 'right', order: 2.5, component: ProofingView });
registerDocumentLayer({ id: 'proofing', place: 'over', order: 3, component: ProofLayer });
registerAction(ProofDocument, { title: '문서 검토', icon: 'review', feature: 'ai.review', when: 'documentOpen', menus: [{ id: MenuId.DocumentMore, group: '2_agent', order: 1 }, { id: MenuId.AppView, group: '2_document', order: 4 }] }, (accessor) => accessor.get(ILayoutService).showView(PROOF_VIEW));
