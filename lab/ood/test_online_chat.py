"""Tests de la leçon « Concevoir un serveur de chat ».

Lance-les depuis lab/ood :  python3 -m unittest test_online_chat -v
"""
import unittest

from online_chat import AddRequest, Chat, GroupChat, Message, PrivateChat, RequestStatus, User, UserService


def service_with(*names):
    service = UserService()
    users = [service.add_user(i + 1, name, 'hash-{}'.format(name)) for i, name in enumerate(names)]
    return service, users


def befriend(service, a, b):
    service.add_friend_request(a.user_id, b.user_id)
    service.approve_friend_request(a.user_id, b.user_id)


class TestUsers(unittest.TestCase):

    def test_add_user(self):
        """add_user crée un User et l’indexe dans users_by_id."""
        service, (alice,) = service_with('Alice')
        self.assertIsInstance(alice, User)
        self.assertIs(service.users_by_id[1], alice)
        self.assertEqual((alice.user_id, alice.name, alice.pass_hash), (1, 'Alice', 'hash-Alice'))
        self.assertEqual(alice.friends_by_id, {})


class TestDemandes(unittest.TestCase):

    def test_demande_rangee_deux_fois(self):
        """La même AddRequest est chez l’expéditeur et chez le destinataire, UNREAD."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        request = service.add_friend_request(2, 1)
        self.assertIsInstance(request, AddRequest)
        self.assertEqual((request.from_user_id, request.to_user_id), (2, 1))
        self.assertIs(request.request_status, RequestStatus.UNREAD)
        self.assertIs(bob.sent_friend_requests_by_friend_id[1], request)
        self.assertIs(alice.received_friend_requests_by_friend_id[2], request)

    def test_accepter_symetrique(self):
        """Accepter : chacun dans friends_by_id de l’autre, demande ACCEPTED et retirée des deux côtés."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        request = service.add_friend_request(2, 1)
        service.approve_friend_request(2, 1)
        self.assertIs(alice.friends_by_id.get(2), bob)
        self.assertIs(bob.friends_by_id.get(1), alice)
        self.assertIs(request.request_status, RequestStatus.ACCEPTED)
        self.assertEqual(bob.sent_friend_requests_by_friend_id, {})
        self.assertEqual(alice.received_friend_requests_by_friend_id, {})

    def test_refuser(self):
        """Refuser : pas d’amitié, demande REJECTED et retirée des deux côtés."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        request = service.add_friend_request(2, 1)
        service.reject_friend_request(2, 1)
        self.assertIs(request.request_status, RequestStatus.REJECTED)
        self.assertEqual(alice.friends_by_id, {})
        self.assertEqual(bob.friends_by_id, {})
        self.assertEqual(bob.sent_friend_requests_by_friend_id, {})
        self.assertEqual(alice.received_friend_requests_by_friend_id, {})

    def test_renvoyer_apres_refus(self):
        """Une demande renvoyée après un refus remplace l’ancienne, elle ne s’empile pas."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        service.add_friend_request(2, 1)
        service.reject_friend_request(2, 1)
        second = service.add_friend_request(2, 1)
        self.assertEqual(list(alice.received_friend_requests_by_friend_id.values()), [second])
        self.assertIs(second.request_status, RequestStatus.UNREAD)

    def test_demandes_croisees(self):
        """Alice et Bob se demandent en même temps : accepter l’une résout l’autre."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        service.add_friend_request(1, 2)
        service.add_friend_request(2, 1)
        service.approve_friend_request(2, 1)
        self.assertIs(alice.friends_by_id.get(2), bob)
        self.assertIs(bob.friends_by_id.get(1), alice)
        for user in (alice, bob):
            self.assertEqual(user.sent_friend_requests_by_friend_id, {}, user.name)
            self.assertEqual(user.received_friend_requests_by_friend_id, {}, user.name)


class TestConversations(unittest.TestCase):

    def test_pas_ami_refuse(self):
        """Écrire à quelqu’un qui n’est pas ami lève ValueError."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        with self.assertRaises(ValueError):
            alice.message_user(2, 'Salut')

    def test_un_seul_private_chat(self):
        """Une seule PrivateChat par paire, partagée par les deux amis, messages dans l’ordre."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        befriend(service, alice, bob)
        first = alice.message_user(2, 'Salut Bob')
        bob.message_user(1, 'Salut Alice')
        chat = alice.friend_ids_to_private_chats[2]
        self.assertIsInstance(chat, PrivateChat)
        self.assertIsInstance(chat, Chat)
        self.assertIs(bob.friend_ids_to_private_chats[1], chat, 'Bob doit voir la même conversation')
        self.assertEqual(set(map(id, chat.users)), {id(alice), id(bob)})
        self.assertEqual([m.message for m in chat.messages], ['Salut Bob', 'Salut Alice'])
        self.assertIsInstance(first, Message)
        self.assertIs(chat.messages[0], first)
        self.assertNotEqual(chat.messages[0].message_id, chat.messages[1].message_id)
        self.assertLessEqual(chat.messages[0].timestamp, chat.messages[1].timestamp)

    def test_retirer_un_ami(self):
        """remove_friend : les deux côtés ; la conversation est gardée mais on ne peut plus écrire."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        befriend(service, alice, bob)
        alice.message_user(2, 'Salut Bob')
        service.remove_friend(1, 2)
        self.assertNotIn(2, alice.friends_by_id)
        self.assertNotIn(1, bob.friends_by_id)
        with self.assertRaises(ValueError):
            bob.message_user(1, 'Tu es là ?')
        self.assertEqual(len(alice.friend_ids_to_private_chats[2].messages), 1)

    def test_groupe(self):
        """Créer un groupe, inviter un ami, poster ; un non-ami ne peut pas être invité."""
        service, (alice, bob, carol) = service_with('Alice', 'Bob', 'Carol')
        befriend(service, alice, bob)
        group = service.create_group_chat(10, 1)
        self.assertIsInstance(group, GroupChat)
        self.assertIs(alice.group_chats_by_id[10], group)
        alice.invite_to_group(10, 2)
        self.assertIs(bob.group_chats_by_id[10], group)
        with self.assertRaises(ValueError):
            alice.invite_to_group(10, 3)
        alice.message_group(10, 'Bienvenue')
        bob.message_group(10, 'Merci')
        self.assertEqual([m.message for m in group.messages], ['Bienvenue', 'Merci'])
        with self.assertRaises(ValueError):
            carol.message_group(10, 'Je peux ?')

    def test_quitter_un_groupe(self):
        """remove_user retire l’utilisateur du groupe et le groupe de l’utilisateur."""
        service, (alice, bob) = service_with('Alice', 'Bob')
        befriend(service, alice, bob)
        group = service.create_group_chat(10, 1)
        alice.invite_to_group(10, 2)
        group.remove_user(bob)
        self.assertNotIn(bob, group.users)
        self.assertNotIn(10, bob.group_chats_by_id)
        with self.assertRaises(ValueError):
            bob.message_group(10, 'Encore moi')

    def test_supprimer_un_compte(self):
        """remove_user nettoie aussi chez les autres : amis, demandes et groupes."""
        service, (alice, bob, carol) = service_with('Alice', 'Bob', 'Carol')
        befriend(service, alice, bob)
        service.add_friend_request(2, 3)
        group = service.create_group_chat(10, 1)
        alice.invite_to_group(10, 2)
        service.remove_user(2)
        self.assertNotIn(2, service.users_by_id)
        self.assertNotIn(2, alice.friends_by_id)
        self.assertNotIn(2, carol.received_friend_requests_by_friend_id)
        self.assertNotIn(bob, group.users)


if __name__ == '__main__':
    unittest.main()
