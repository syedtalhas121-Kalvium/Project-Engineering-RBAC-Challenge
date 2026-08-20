import os
import sys
import requests

BASE_URL = os.environ.get('BASE_URL', 'http://localhost:5000/api')
EXPECTED = os.environ.get('EXPECTED', 'fixed')


def signup(email):
    response = requests.post(
        f'{BASE_URL}/auth/signup',
        json={'email': email, 'password': 'Password123!', 'name': email.split('@')[0].title()},
        timeout=5,
    )
    assert response.status_code == 201, (response.status_code, response.text)
    payload = response.json()
    return payload['token'], payload['user']


def headers(token):
    return {'Authorization': f'Bearer {token}'}


def main():
    alice_token, alice = signup('alice@example.com')
    bob_token, bob = signup('bob@example.com')
    alice_headers = headers(alice_token)
    bob_headers = headers(bob_token)

    private_event_response = requests.post(
        f'{BASE_URL}/events',
        headers=alice_headers,
        json={
            'title': 'Alice private dinner',
            'description': 'A private event for Alice',
            'date': '2026-09-01',
            'invitedEmails': [],
        },
        timeout=5,
    )
    assert private_event_response.status_code == 201, private_event_response.text
    private_event = private_event_response.json()
    event_id = private_event['id']

    list_response = requests.get(f'{BASE_URL}/events', headers=bob_headers, timeout=5)
    detail_response = requests.get(f'{BASE_URL}/events/{event_id}', headers=bob_headers, timeout=5)
    rsvp_response = requests.post(f'{BASE_URL}/events/{event_id}/rsvp', headers=bob_headers, timeout=5)
    delete_response = requests.delete(f'{BASE_URL}/events/{event_id}', headers=bob_headers, timeout=5)

    if EXPECTED == 'broken':
        assert list_response.status_code == 200 and len(list_response.json()) == 1, list_response.text
        assert detail_response.status_code == 200 and detail_response.json()['title'] == 'Alice private dinner', detail_response.text
        assert rsvp_response.status_code == 200, rsvp_response.text
        assert delete_response.status_code == 200, delete_response.text
        print('Broken baseline reproduced: Bob listed, viewed, RSVPed, and deleted Alice\'s private event.')
        return

    assert list_response.status_code == 200 and list_response.json() == [], list_response.text
    assert detail_response.status_code == 403 and 'title' not in detail_response.json(), detail_response.text
    assert rsvp_response.status_code == 403, rsvp_response.text
    assert delete_response.status_code == 403, delete_response.text

    invited_event_response = requests.post(
        f'{BASE_URL}/events',
        headers=alice_headers,
        json={
            'title': 'Invited RSVP test',
            'description': 'Bob is invited',
            'date': '2026-09-02',
            'invitedEmails': [bob['email']],
        },
        timeout=5,
    )
    assert invited_event_response.status_code == 201, invited_event_response.text
    invited_event_id = invited_event_response.json()['id']

    first_rsvp = requests.post(f'{BASE_URL}/events/{invited_event_id}/rsvp', headers=bob_headers, timeout=5)
    duplicate_rsvp = requests.post(f'{BASE_URL}/events/{invited_event_id}/rsvp', headers=bob_headers, timeout=5)
    invited_detail = requests.get(f'{BASE_URL}/events/{invited_event_id}', headers=bob_headers, timeout=5)
    owner_delete = requests.delete(f'{BASE_URL}/events/{invited_event_id}', headers=alice_headers, timeout=5)

    assert first_rsvp.status_code == 200, first_rsvp.text
    assert duplicate_rsvp.status_code == 400, duplicate_rsvp.text
    assert invited_detail.status_code == 200 and invited_detail.json()['isInvited'] is True, invited_detail.text
    assert owner_delete.status_code == 200, owner_delete.text
    print('Fixed flow passed: list scoped, private access blocked, RSVP protected, duplicate RSVP rejected, and only owner deletion allowed.')


if __name__ == '__main__':
    main()
