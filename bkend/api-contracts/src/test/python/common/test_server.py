from urllib.request import urlopen

from common.server import started_server


class TestTheStartedServerAsThePythonTestsReachIt:
    def test_it_answers_on_the_address_contract_server_json_gives(self):
        # given
        base_url = started_server()["baseUrl"]

        # when
        with urlopen(f"{base_url}/api/auth/me") as answer:
            status = answer.status

        # then
        assert status == 200
