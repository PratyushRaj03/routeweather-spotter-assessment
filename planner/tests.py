from datetime import datetime, timezone, timedelta
from unittest.mock import patch
import json
from django.test import SimpleTestCase, Client
from .risk import risk, metrics, rank_routes
from .geometry import route_from_trip,sample_route,decode_polyline
from .service import weather_at,make_plan
from .providers import ProviderError

START={"label":"Chicago","lat":41.8781,"lon":-87.6298}
END={"label":"Indianapolis","lat":39.7684,"lon":-86.1581}
class RiskTests(SimpleTestCase):
    def test_wind_boundaries(self):
        for wind,expected in [(0,0),(24.999,0),(25,1),(34.999,1),(35,2),(44.999,2),(45,3),(54.999,3),(55,4)]:
            self.assertEqual(risk(wind,0,0,20000),expected)
    def test_rain_boundaries(self):
        for rain,expected in [(0,0),(.099,0),(.1,1),(.249,1),(.25,2),(.499,2),(.5,3),(1,3),(1.001,4)]:
            self.assertEqual(risk(0,rain,0,20000),expected)
    def test_snow_boundaries(self):
        for snow,expected in [(0,0),(.499,0),(.5,1),(.999,1),(1,2),(1.999,2),(2,3),(3,3),(3.001,4)]:
            self.assertEqual(risk(0,0,snow,20000),expected)
    def test_cargo_strict_thresholds(self):
        self.assertEqual(risk(45,0,0,30000),3)
        self.assertEqual(risk(45,0,0,30001),4)
        self.assertEqual(risk(35,0,0,40000),2)
        self.assertEqual(risk(35,0,0,40001),3)
        self.assertEqual(risk(55,0,0,0),4)
    def test_worst_condition(self):self.assertEqual(risk(20,.6,1.2,35000),3)
    def test_invalid_data(self):
        for invalid in [None,float("nan"),-1]:
            with self.assertRaises(ValueError):risk(invalid,0,0,20000)
    def test_interval_weighting(self):
        res=metrics([{"mile":0,"risk":0},{"mile":10,"risk":2},{"mile":15,"risk":1},{"mile":25,"risk":3}])
        self.assertEqual(res["milesByRisk"],[0,0,15,10,0]);self.assertEqual(res["averageRisk"],2.4)
    def test_exclusion_and_order(self):
        a={"id":"a","durationSeconds":2,"metrics":{"eligible":False,"milesByRisk":[0,0,0,0,1],"averageRisk":4}}
        b={"id":"b","durationSeconds":100,"metrics":{"eligible":True,"milesByRisk":[0,0,1,0,0],"averageRisk":2}}
        c={"id":"c","durationSeconds":1,"metrics":{"eligible":True,"milesByRisk":[0,0,0,1,0],"averageRisk":3}}
        self.assertEqual(rank_routes([a,b,c]),"b");self.assertIsNone(rank_routes([a]))
    def test_avg_then_time(self):
        def mock(id,avg,t):return {"id":id,"durationSeconds":t,"metrics":{"eligible":True,"milesByRisk":[0,0,0,0,0],"averageRisk":avg}}
        self.assertEqual(rank_routes([mock("a",1,1),mock("b",.5,2),mock("c",.5,1)]),"c")
class GeometryTests(SimpleTestCase):
    def test_decode_known(self):
        self.assertEqual(decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@",5)[:2],[[38.5,-120.2],[40.7,-120.95]])
    def test_sampling_and_eta(self):
        r={"distanceMiles":23,"distances":[0,8,23],"times":[0,600,1800],"geometry":[[40,-87],[40.1,-87],[40.3,-87]]}
        p=sample_route(r,10)
        self.assertEqual([c["mile"] for c in p],[0,10,20,23])
        self.assertEqual(p[0]["elapsedSeconds"],0);self.assertEqual(p[-1]["elapsedSeconds"],1800)
        self.assertGreater(p[1]["elapsedSeconds"],600)
class ServiceTests(SimpleTestCase):
    def test_nearest_hour_missing(self):
        t=datetime(2026,12,30,10,tzinfo=timezone.utc);s={t:(12,0,0),t+timedelta(hours=1):(20,.2,0)}
        self.assertEqual(weather_at(s,t+timedelta(minutes=29)),(12,0,0))
        self.assertEqual(weather_at(s,t+timedelta(minutes=30)),(20,.2,0))
        with self.assertRaises(ProviderError):weather_at(s,t+timedelta(hours=5))
    def test_demo(self):
        t=datetime.now(timezone.utc)+timedelta(hours=1)
        result=make_plan(START,END,t,35000,25,"demo")
        self.assertEqual(len(result["routes"]),3);self.assertEqual(result["mode"],"demo")
        self.assertIsNotNone(result["recommendedId"])
        self.assertTrue(any(not r["metrics"]["eligible"] for r in result["routes"]))
        for r in result["routes"]:
            self.assertEqual(r["checkpoints"][0]["mile"],0)
            self.assertAlmostEqual(sum(r["metrics"]["milesByRisk"]),r["distanceMiles"],places=1)
            self.assertEqual(len(r["checkpoints"][0]["forecastRisk"]),49)
    def test_10_25_50(self):
        t=datetime.now(timezone.utc)
        counts=[sum(len(r["checkpoints"]) for r in make_plan(START,END,t,20000,s,"demo")["routes"]) for s in (10,25,50)]
        self.assertGreater(counts[0],counts[1]);self.assertGreater(counts[1],counts[2])
class APITests(SimpleTestCase):
    def setUp(self):
        self.client=Client();self.body={"origin":START,"destination":END,"departure":datetime.now(timezone.utc).isoformat(),"loadWeight":35000,"intervalMiles":25,"mode":"demo"}
    def test_health(self):
        self.assertEqual(self.client.get('/api/health').json()['framework'],'Django')
    def test_demo_post(self):
        res=self.client.post('/api/plan',data=json.dumps(self.body),content_type='application/json')
        self.assertEqual(res.status_code,200);self.assertEqual(len(res.json()['routes']),3)
    def test_bad_interval(self):
        self.body['intervalMiles']=1
        self.assertEqual(self.client.post('/api/plan',data=self.body,content_type='application/json').status_code,400)
    def test_bad_weight(self):
        self.body['loadWeight']=-1
        self.assertEqual(self.client.post('/api/plan',data=self.body,content_type='application/json').status_code,400)
    def test_invalid_coords(self):
        self.body['origin']={'label':'bad','lat':500,'lon':0}
        self.assertEqual(self.client.post('/api/plan',data=self.body,content_type='application/json').status_code,400)
    def test_geocode(self):
        with patch('planner.views.find_places',return_value=[START]):
            self.assertEqual(self.client.get('/api/geocode?q=Chicago').json()['results'],[START])
    def test_provider_error(self):
        with patch('planner.views.make_plan',side_effect=ProviderError('Unavailable')):
            self.assertEqual(self.client.post('/api/plan',data=self.body,content_type='application/json').status_code,502)
