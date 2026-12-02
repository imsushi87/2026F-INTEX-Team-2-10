/**
 * data/page-sections.js — which parts of the public site staff can edit in
 * Site management (PAGECONTENT Page + Section), with the text shown until a
 * version is published. The public page shows the highest published Version.
 *
 * To make another bit of text editable: add it here, then use
 * pageText('Page', 'Section') in the view (blank lines start a new paragraph).
 */
const site = require('./site');

module.exports = [
  { page: 'Home', section: 'Headline', where: 'Home page, big heading over the photo', text: 'Rise & care for the Solomon Islands' },
  { page: 'Home', section: 'Mission', where: 'Home page under the heading, and the About page', text: site.mission },
  { page: 'About', section: 'History', where: 'About page, first paragraph of “Our story”',
    text: 'Solomon Rise & Care Association was founded in 2025 by Corey and Janis Lindley while they were serving an 18-month mission in the Solomon Islands. They saw families who couldn’t pay school fees, homes without safe water, and young people with no path to a job.' },
  { page: 'Our work', section: 'Headline', where: 'Our Work page, main heading', text: 'Three pillars, one goal: families who can stand on their own' },
  { page: 'Get involved', section: 'Headline', where: 'Get Involved page, main heading', text: 'Help families in the Solomon Islands rise' },
  { page: 'Get involved', section: 'Introduction', where: 'Get Involved page, under the heading',
    text: 'Choose a path, tell us a little about yourself, and a real person from SR&C will reply within 5 business days.' },
];
