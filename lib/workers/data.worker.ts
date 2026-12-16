import { expose } from 'comlink';
import { DataSession } from './data/engine';

expose(new DataSession());
