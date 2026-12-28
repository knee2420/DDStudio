// 본체에서 도는 기능을 모두 불러온다. 불러오면 스스로 등록한다
import '../platform/files/node/fileService';
import '../platform/layout/node/layoutStorageService';
import '../platform/opener/node/openerHostService';
import '../platform/settings/node/settingsStorageService';
import '../platform/storage/node/indexStorageService';
import '../platform/workspaces/node/workspacesHostService';
import '../platform/agentTasks/node/taskService';
import '../platform/agentTasks/node/approvalService';
import '../platform/agentTasks/node/activityService';
import '../platform/agentTasks/node/commandGate';
import '../platform/agentBackends/node/agentBackendService';
import '../platform/agentHost/node/agentHostStarter';
import '../platform/agentHost/node/agentMeter';
import '../platform/agentTrace/node/agentTraceHostService';
import '../platform/documentReader/node/documentReaderService';
import '../platform/images/node/imageService';
import '../platform/jobs/node/jobService';
import '../platform/ocr/node/ocrService';
import '../platform/snapshots/node/snapshotService';
import '../platform/webContentExtractor/node/webContentService';

import './services/searchIndex/node/searchIndexHostService';

import './contrib/documentTools/node/documentTools.host.contribution';
import './contrib/screenMarks/node/screenMarks.host.contribution';
import './contrib/files/node/files.host.contribution';
import './contrib/versions/node/versions.host.contribution';
import './contrib/review/node/review.host.contribution';
import './contrib/sources/node/sources.host.contribution';
import './contrib/marks/node/marks.host.contribution';
import './contrib/evidence/node/evidence.host.contribution';
