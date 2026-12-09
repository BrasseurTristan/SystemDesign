"""Serveur de chat : le squelette à compléter (leçon « Concevoir un serveur de chat »).

Remplace chaque `raise NotImplementedError` par ton code, puis lance :
    python3 -m unittest test_online_chat -v
"""
import time  # pour les timestamps
from abc import ABCMeta
from enum import Enum


class RequestStatus(Enum):
    """Les états d’une demande d’ami (déjà écrits)."""

    UNREAD = 0
    READ = 1
    ACCEPTED = 2
    REJECTED = 3


class AddRequest:
    """Une demande d’ami."""

    def __init__(self, from_user_id, to_user_id, request_status, timestamp):
        """Garde les quatre arguments dans des attributs du même nom."""
        raise NotImplementedError


class Message:
    """Un message : un identifiant, le texte et l’heure."""

    def __init__(self, message_id, message, timestamp):
        """Garde les trois arguments dans des attributs du même nom."""
        raise NotImplementedError


class Chat(metaclass=ABCMeta):
    """Une conversation : une abstract class (classe abstraite)."""

    def __init__(self, chat_id):
        """Garde `chat_id`, et deux listes vides : `users` et `messages`."""
        raise NotImplementedError

    def post(self, text):
        """Ajoute un `Message` en fin de liste (identifiant unique dans la conversation,
        `time.time()` comme timestamp) et le renvoie."""
        raise NotImplementedError


class PrivateChat(Chat):
    """La conversation privée de deux amis."""

    def __init__(self, chat_id, first_user, second_user):
        """Transmet `chat_id` à `Chat`, puis ajoute les deux utilisateurs à `users`."""
        raise NotImplementedError


class GroupChat(Chat):
    """Une conversation de groupe."""

    def add_user(self, user):
        """Ajoute `user` au groupe, et le groupe à `user.group_chats_by_id`."""
        raise NotImplementedError

    def remove_user(self, user):
        """Retire `user` du groupe, et le groupe de `user.group_chats_by_id`."""
        raise NotImplementedError


class User:
    """Un utilisateur et ses index (des dicts, pour répondre en O(1) en moyenne)."""

    def __init__(self, user_id, name, pass_hash):
        """Garde `user_id`, `name`, `pass_hash`, et cinq dicts vides :
        - `friends_by_id` : identifiant d’ami → User ;
        - `friend_ids_to_private_chats` : identifiant d’ami → PrivateChat ;
        - `group_chats_by_id` : identifiant de groupe → GroupChat ;
        - `received_friend_requests_by_friend_id` : identifiant → AddRequest reçue ;
        - `sent_friend_requests_by_friend_id` : identifiant → AddRequest envoyée.
        """
        raise NotImplementedError

    def message_user(self, friend_id, message):
        """Poste `message` dans la conversation privée avec cet ami et renvoie le `Message`.

        Pas ami : `ValueError`. Première fois : crée la `PrivateChat` et range-la
        chez les deux amis. Choisis un `chat_id` unique (un compteur suffit).
        """
        raise NotImplementedError

    def message_group(self, group_id, message):
        """Poste dans un groupe dont on est membre et renvoie le `Message` ; sinon `ValueError`."""
        raise NotImplementedError

    def invite_to_group(self, group_id, friend_id):
        """Ajoute un ami à un de ses groupes ; `ValueError` si ce n’est pas un ami ou pas son groupe."""
        raise NotImplementedError


class UserService:
    """Le point d’entrée : tous les utilisateurs, par identifiant."""

    def __init__(self):
        """`users_by_id` : un dict vide."""
        raise NotImplementedError

    def add_user(self, user_id, name, pass_hash):
        """Crée le `User`, l’indexe et le renvoie."""
        raise NotImplementedError

    def remove_user(self, user_id):
        """Supprime le compte et nettoie chez les autres : amis, demandes et groupes."""
        raise NotImplementedError

    def add_friend_request(self, from_user_id, to_user_id):
        """Crée une `AddRequest` UNREAD, la range chez l’expéditeur (envoyées) et chez le
        destinataire (reçues), et la renvoie. Une nouvelle demande remplace l’ancienne."""
        raise NotImplementedError

    def approve_friend_request(self, from_user_id, to_user_id):
        """Accepte : chacun entre dans `friends_by_id` de l’autre, la demande passe ACCEPTED
        et sort des dicts des deux côtés. Une demande dans l’autre sens sort aussi."""
        raise NotImplementedError

    def reject_friend_request(self, from_user_id, to_user_id):
        """Refuse : la demande passe REJECTED et sort des dicts des deux côtés."""
        raise NotImplementedError

    def remove_friend(self, user_id, friend_id):
        """Retire l’amitié des deux côtés. La conversation privée est gardée."""
        raise NotImplementedError

    def create_group_chat(self, chat_id, creator_id):
        """Crée un `GroupChat` dont le créateur est le premier membre, et le renvoie."""
        raise NotImplementedError
