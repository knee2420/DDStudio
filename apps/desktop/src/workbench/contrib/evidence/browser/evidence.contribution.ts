import './evidence.css';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { registerAction } from '../../../../platform/actions/common/actions';
import { ILayoutService } from '../../../browser/layout';
import { registerView } from '../../../common/views';
import { EVIDENCE_VIEW, ShowClaim } from '../common/evidence';
import { ClaimRail } from './claimRail';
import { EvidenceBadge } from './evidenceBadge';
import { activeClaim } from './evidenceState';

registerDocumentLayer({ id: 'evidence', place: 'over', order: 1, component: EvidenceBadge });
registerView({ id: EVIDENCE_VIEW, title: '근거', icon: 'quote', location: 'right', order: 4, component: ClaimRail });
registerAction(ShowClaim, { title: '근거 보기', palette: false }, (accessor, { claimId }) => {
  activeClaim.set(claimId);
  accessor.get(ILayoutService).showView(EVIDENCE_VIEW);
});
