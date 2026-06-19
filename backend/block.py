import hashlib
import json
import time
from transaction import Transaction


class Block:
    def __init__(self, index, previous_hash, transactions, nonce=0, timestamp=None, miner=None):
        self.index = index
        self.previous_hash = previous_hash
        self.transactions = transactions
        self.nonce = nonce
        self.timestamp = timestamp or int(time.time())
        self.miner = miner
        self._hash_cache = None
        self.hash = self.calculate_hash()

    def _hash_payload(self):
        return {
            'index': self.index,
            'previous_hash': self.previous_hash,
            'transactions': [tx.get_hash() for tx in self.transactions],
            'nonce': self.nonce,
            'timestamp': self.timestamp,
            'miner': self.miner
        }

    def calculate_hash(self):
        payload = self._hash_payload()
        block_string = json.dumps(payload, sort_keys=True)
        return hashlib.sha256(block_string.encode('utf-8')).hexdigest()

    def recalculate_hash(self):
        self._hash_cache = None
        self.hash = self.calculate_hash()
        self._hash_cache = self.hash
        return self.hash

    def to_dict(self):
        return {
            'index': self.index,
            'previous_hash': self.previous_hash,
            'transactions': [tx.to_dict() for tx in self.transactions],
            'transaction_hashes': [tx.get_hash() for tx in self.transactions],
            'nonce': self.nonce,
            'timestamp': self.timestamp,
            'miner': self.miner,
            'hash': self.hash
        }

    @classmethod
    def from_dict(cls, block_dict):
        transactions = [Transaction.from_dict(tx) for tx in block_dict['transactions']]
        block = cls(
            index=block_dict['index'],
            previous_hash=block_dict['previous_hash'],
            transactions=transactions,
            nonce=block_dict['nonce'],
            timestamp=block_dict['timestamp'],
            miner=block_dict.get('miner')
        )
        block._hash_cache = block_dict['hash']
        block.hash = block_dict['hash']
        return block


class Blockchain:
    def __init__(self, difficulty=4, reward=50):
        self.chain = []
        self.difficulty = difficulty
        self.reward = reward
        self.create_genesis_block()

    def create_genesis_block(self):
        genesis_tx = Transaction(
            sender='0x0000000000000000000000000000000000000000',
            recipient='0x0000000000000000000000000000000000000000',
            amount=0,
            tx_type='genesis'
        )
        genesis_block = Block(
            index=0,
            previous_hash='0' * 64,
            transactions=[genesis_tx],
            nonce=0,
            timestamp=1234567890
        )
        while not genesis_block.hash.startswith('0' * self.difficulty):
            genesis_block.nonce += 1
            genesis_block.recalculate_hash()
        self.chain.append(genesis_block)

    def get_last_block(self):
        return self.chain[-1]

    def get_block_by_index(self, index):
        if 0 <= index < len(self.chain):
            return self.chain[index]
        return None

    def get_block_by_hash(self, block_hash):
        for block in self.chain:
            if block.hash == block_hash:
                return block
        return None

    def is_valid_proof(self, block):
        return block.hash.startswith('0' * self.difficulty)

    def mine_block(self, pending_transactions, miner_address):
        reward_tx = Transaction(
            sender='0x0000000000000000000000000000000000000000',
            recipient=miner_address,
            amount=self.reward,
            tx_type='reward'
        )
        transactions = list(pending_transactions) + [reward_tx]

        new_block = Block(
            index=len(self.chain),
            previous_hash=self.get_last_block().hash,
            transactions=transactions,
            miner=miner_address
        )

        while not new_block.hash.startswith('0' * self.difficulty):
            new_block.nonce += 1
            new_block.recalculate_hash()

        self.chain.append(new_block)
        return new_block

    def is_chain_valid(self, verbose=False):
        errors = []
        for i in range(1, len(self.chain)):
            current_block = self.chain[i]
            previous_block = self.chain[i - 1]

            recalculated = current_block.calculate_hash()
            if current_block.hash != recalculated:
                errors.append(f"Block #{i}: hash mismatch. stored={current_block.hash[:20]}... calculated={recalculated[:20]}...")

            if current_block.previous_hash != previous_block.hash:
                errors.append(f"Block #{i}: previous_hash mismatch. block.prev={current_block.previous_hash[:20]}... prev.hash={previous_block.hash[:20]}...")

            if not self.is_valid_proof(current_block):
                errors.append(f"Block #{i}: invalid PoW. hash={current_block.hash[:20]}... (difficulty={self.difficulty})")

            current_tx_hashes = [tx.get_hash() for tx in current_block.transactions]
            for j, tx in enumerate(current_block.transactions):
                if not tx.verify_signature() and tx.tx_type not in ('genesis', 'reward'):
                    errors.append(f"Block #{i} tx #{j}: invalid signature")

        if verbose and errors:
            for err in errors:
                print(f"  [CHAIN ERROR] {err}")

        return len(errors) == 0

    def get_validation_errors(self):
        errors = []
        for i in range(1, len(self.chain)):
            current_block = self.chain[i]
            previous_block = self.chain[i - 1]

            recalculated = current_block.calculate_hash()
            if current_block.hash != recalculated:
                errors.append({
                    'block': i,
                    'type': 'hash_mismatch',
                    'stored': current_block.hash,
                    'calculated': recalculated
                })

            if current_block.previous_hash != previous_block.hash:
                errors.append({
                    'block': i,
                    'type': 'previous_hash_mismatch',
                    'block_previous_hash': current_block.previous_hash,
                    'previous_block_hash': previous_block.hash
                })

            if not self.is_valid_proof(current_block):
                errors.append({
                    'block': i,
                    'type': 'invalid_pow',
                    'hash': current_block.hash
                })

        return errors

    def get_chain_length(self):
        return len(self.chain)

    def to_dict(self):
        return [block.to_dict() for block in self.chain]
