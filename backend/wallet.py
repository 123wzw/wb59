import hashlib
import json
import os
from ecdsa import SigningKey, VerifyingKey, SECP256k1


class Wallet:
    def __init__(self, private_key=None):
        if private_key:
            self.private_key = SigningKey.from_string(bytes.fromhex(private_key), curve=SECP256k1)
        else:
            self.private_key = SigningKey.generate(curve=SECP256k1)
        self.public_key = self.private_key.get_verifying_key()
        self.address = self._generate_address()

    def _generate_address(self):
        pub_key_bytes = self.public_key.to_string()
        sha256_hash = hashlib.sha256(pub_key_bytes).digest()
        ripemd160_hash = hashlib.new('ripemd160', sha256_hash).digest()
        return '0x' + ripemd160_hash.hex()[:40]

    def get_private_key_hex(self):
        return self.private_key.to_string().hex()

    def get_public_key_hex(self):
        return self.public_key.to_string().hex()

    def sign(self, message):
        if isinstance(message, dict):
            message = json.dumps(message, sort_keys=True)
        message_bytes = message.encode('utf-8')
        return self.private_key.sign(message_bytes).hex()

    @staticmethod
    def verify_signature(public_key_hex, message, signature_hex):
        if isinstance(message, dict):
            message = json.dumps(message, sort_keys=True)
        try:
            public_key = VerifyingKey.from_string(bytes.fromhex(public_key_hex), curve=SECP256k1)
            message_bytes = message.encode('utf-8')
            signature = bytes.fromhex(signature_hex)
            return public_key.verify(signature, message_bytes)
        except Exception:
            return False

    @staticmethod
    def generate_wallet():
        return Wallet()

    @staticmethod
    def wallet_from_private_key(private_key_hex):
        return Wallet(private_key=private_key_hex)

    def to_dict(self):
        return {
            'address': self.address,
            'public_key': self.get_public_key_hex(),
            'private_key': self.get_private_key_hex()
        }


class AccountManager:
    def __init__(self, storage_file='accounts.json'):
        self.storage_file = storage_file
        self.wallets = {}
        self._load_accounts()

    def _load_accounts(self):
        if os.path.exists(self.storage_file):
            with open(self.storage_file, 'r') as f:
                data = json.load(f)
                for addr, wallet_data in data.items():
                    wallet = Wallet.wallet_from_private_key(wallet_data['private_key'])
                    self.wallets[addr] = wallet

    def _save_accounts(self):
        data = {addr: wallet.to_dict() for addr, wallet in self.wallets.items()}
        with open(self.storage_file, 'w') as f:
            json.dump(data, f, indent=2)

    def create_account(self):
        wallet = Wallet.generate_wallet()
        self.wallets[wallet.address] = wallet
        self._save_accounts()
        return wallet.to_dict()

    def import_account(self, private_key_hex):
        wallet = Wallet.wallet_from_private_key(private_key_hex)
        self.wallets[wallet.address] = wallet
        self._save_accounts()
        return wallet.to_dict()

    def get_account(self, address):
        return self.wallets.get(address)

    def get_all_accounts(self):
        return [{'address': addr, 'public_key': w.get_public_key_hex()} for addr, w in self.wallets.items()]

    def sign_transaction(self, address, transaction):
        wallet = self.wallets.get(address)
        if not wallet:
            return None
        return wallet.sign(transaction)
