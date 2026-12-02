import './bids-explorer.js';
import { syntheticProvider } from './synthetic.js';

document.querySelector('bids-explorer')!.provider = syntheticProvider();
