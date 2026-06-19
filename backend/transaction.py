import hashlib
import json
import time


class Transaction:
    def __init__(self, sender, recipient, amount, data=None, tx_type='transfer', nonce=0):
        self.sender = sender
        self.recipient = recipient
        self.amount = amount
        self.data = dict(data) if data else {}
        self.tx_type = tx_type
        self.nonce = nonce
        self.timestamp = int(time.time())
        self.signature = None
        self.public_key = None
        self._hash_cache = None

    def _hash_payload(self):
        return {
            'sender': self.sender,
            'recipient': self.recipient,
            'amount': self.amount,
            'tx_type': self.tx_type,
            'nonce': self.nonce,
            'timestamp': self.timestamp,
        }

    def to_dict(self, include_signature=True):
        tx_dict = self._hash_payload()
        tx_dict['data'] = self.data
        if include_signature and self.signature:
            tx_dict['signature'] = self.signature
            tx_dict['public_key'] = self.public_key
        return tx_dict

    def to_json(self, include_signature=True):
        return json.dumps(self.to_dict(include_signature), sort_keys=True)

    def get_hash(self):
        if self._hash_cache is None:
            payload = self._hash_payload()
            tx_string = json.dumps(payload, sort_keys=True)
            self._hash_cache = hashlib.sha256(tx_string.encode('utf-8')).hexdigest()
        return self._hash_cache

    def sign(self, wallet):
        self.public_key = wallet.get_public_key_hex()
        self.signature = wallet.sign(self._hash_payload())
        _ = self.get_hash()
        return self.signature

    def verify_signature(self):
        if not self.signature or not self.public_key:
            return False
        from wallet import Wallet
        return Wallet.verify_signature(self.public_key, self._hash_payload(), self.signature)

    @classmethod
    def from_dict(cls, tx_dict):
        tx = cls(
            sender=tx_dict['sender'],
            recipient=tx_dict['recipient'],
            amount=tx_dict['amount'],
            data=tx_dict.get('data', {}),
            tx_type=tx_dict.get('tx_type', 'transfer'),
            nonce=tx_dict.get('nonce', 0)
        )
        tx.timestamp = tx_dict.get('timestamp', tx.timestamp)
        tx.signature = tx_dict.get('signature')
        tx.public_key = tx_dict.get('public_key')
        _ = tx.get_hash()
        return tx


class TransactionPool:
    def __init__(self):
        self.pending_transactions = []

    def add_transaction(self, transaction):
        if self._validate_transaction(transaction):
            self.pending_transactions.append(transaction)
            return True
        return False

    def _validate_transaction(self, transaction):
        if not transaction.verify_signature():
            return False
        return True

    def get_pending_transactions(self, limit=None):
        if limit:
            return self.pending_transactions[:limit]
        return self.pending_transactions.copy()

    def remove_transactions(self, transactions):
        tx_hashes = {tx.get_hash() for tx in transactions}
        self.pending_transactions = [
            tx for tx in self.pending_transactions
            if tx.get_hash() not in tx_hashes
        ]

    def get_transaction_count(self):
        return len(self.pending_transactions)

    def clear(self):
        self.pending_transactions = []
