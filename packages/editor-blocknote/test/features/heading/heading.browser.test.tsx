import { describe } from 'vitest';
import { testExamples } from '../../specExamples';
import { spec } from './spec';

describe('명세의 예시', () => testExamples(spec));
