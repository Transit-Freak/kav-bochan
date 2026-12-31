"""Offline link contracts between Bochani's tools and Kol Yeda."""
import unittest
from unittest.mock import patch
from urllib.parse import quote

import bochani_ai as bot


class KnowledgeLinks(unittest.TestCase):
    def link(self, **fields):
        return bot.link_for('bus/', fields)

    def test_route_and_line_number(self):
        self.assertEqual(self.link(line='190', bus_report='depart'), 'bus/#v1//line/?q=190&report=depart')
        self.assertEqual(self.link(route_id='15521', line='190', bus_report='contract'),
                         'bus/#v1//route/15521/depart?vehicle=1&tag=1')
        self.assertEqual(self.link(route_id='15521', bus_report='runs'),
                         'bus/#v1//route/15521/tickets?view=quarter&detail=runs')
        self.assertEqual(self.link(line='12א', bus_report='runs'), 'bus/#v1//line/?q=12%D7%90&report=runs')
        self.assertEqual(self.link(bus_report='hours'), 'bus/#v1//line/?report=hours')
        self.assertEqual(self.link(line='190', bus_report='bodies'), 'bus/#v1//line/?q=190&report=vehicle')

    def test_calendar(self):
        self.assertEqual(self.link(stop_code='12345',bus_period='30'), 'bus/#v1/last30/station/12345')
        self.assertEqual(self.link(stop_code='12345',bus_period='2026-12-30'), 'bus/#v1/20261230/station/12345')
        self.assertEqual(self.link(bus_period='2026-10-01~2026-12-30-fri'), 'bus/#v1/20261001-20261230~fri/home/')
        self.assertEqual(self.link(bus_period='7-wk'), 'bus/#v1/last7~wk/home/')
        for bad in ('2026-02-30', '2026-11-30~2026-10-04','/../../','%3C','not-a-date'):
            self.assertEqual(self.link(bus_period=bad),'bus/')

    def test_scopes_and_ranking(self):
        with patch.object(bot, 'canon_city', return_value='קרית מלאכי'):
            self.assertEqual(self.link(city='קריית מלאכי', bus_report='contract'),
                             'bus/#v1//town/'+quote('קרית מלאכי')+'?measure=contract')
        self.assertEqual(self.link(operator='דן', bus_report='bodies',bus_body='double'),
                         'bus/#v1//operator/'+quote('דן')+'?measure=bodies&body=double')
        self.assertEqual(self.link(bus_report='agency',bus_measure='exceptions',bus_deviation='small'),
                         'bus/#v1//agency/?measure=exceptions&deviation=small')
        self.assertEqual(self.link(bus_report='leaders',bus_measure='lateStops',bus_group='lines'),
                         'bus/#v1//leaders/?group=lines&focus=lateStops')
        self.assertEqual(self.link(bus_report='bodies',bus_group='types',bus_body='intercity'),
                         'bus/#v1//bodies/?group=types&body=intercity')
        self.assertEqual(self.link(bus_report='cluster'), 'bus/#v1//agency/?area=second')
        self.assertEqual(self.link(line='12&x=10',route_id='../../',bus_report=['depart']), 'bus/')

    def test_guidance(self):
        for page in ('bus/', 'bus/changes/', 'bus/classic.html', 'light-rail/', 'account/#t=bus', 'account/#t=light-rail'):
            self.assertIn(page, bot.PAGES)
            self.assertTrue(any(t['page']==page for t in bot.GUIDE))
        self.assertEqual(bot.link_for('bus/changes/',{'line':'190'}), 'bus/changes/?q=190')
        self.assertEqual(bot.link_for('bus/classic.html',{}), 'bus/classic.html')
        self.assertEqual(self.link(line='190',bus_report='changes'), 'bus/#v1//line/?q=190&report=changes')
        self.assertEqual(bot.target_link('bus/',bot.UI['bus/']['line_search'],{'route_id':'15521'}),'bus/#v1//line/')
        self.assertEqual(bot.target_link('bus/',bot.UI['bus/']['trip_filter'],{'route_id':'15521'}),'bus/#v1//route/15521/depart')
        self.assertEqual(bot.source_links('מקור: כל ידע',[])[0]['path'],'bus/')
        self.assertEqual(bot.source_links('מקור: מדד הדיוק',[])[0]['path'],'bus/')
        self.assertEqual(bot.fix_link_tool({'label':'כל ידע','path':'account/#t=bus'})['path'],'account/#t=bus')
        self.assertEqual(bot.link_for('live-bus/',{'stop_code':'12345'}),'live-bus/#s=12345')


if __name__ == '__main__':
    unittest.main()
