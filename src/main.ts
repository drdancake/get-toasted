import './style.css';

// ?v=tap opens the first tap-the-buttons build, ?v=toss1 the first toss toy.
// ?v=kitchen opens the full kitchen (the shift: freezer, fryers, bowl, boxes), which is also a button on the title.
// Everything else gets the Rush: a lunch shift on the fryer in two and a half minutes, on one screen.
const version = new URLSearchParams(location.search).get('v');
if (version === 'tap') void import('./tap-main');
else if (version === 'toss1') void import('./toss/main');
else if (version === 'kitchen') void import('./shift/main');
else void import('./rush/main');
