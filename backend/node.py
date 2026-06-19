from block import Blockchain
from transaction import Transaction, TransactionPool
from wallet import Wallet
from evm import ContractCompiler, ContractExecutor
from fee_model import FeeModel


class BlockchainNode:
    def __init__(self, difficulty=4, reward=50):
        self.blockchain = Blockchain(difficulty=difficulty, reward=reward)
        self.transaction_pool = TransactionPool()
        self.contract_executor = ContractExecutor()
        self.balances = {}
        self.nonces = {}
        self.contract_deployments = {}
        self.collected_fees = {}

    def get_balance(self, address):
        balance = self.balances.get(address, 0)
        for block in self.blockchain.chain:
            for tx in block.transactions:
                if tx.recipient == address:
                    balance += tx.amount
                if tx.sender == address:
                    balance -= tx.amount
                tx_fee = tx.data.get('_fee', 0) if tx.tx_type not in ('genesis', 'reward') else 0
                if tx.sender == address:
                    balance -= tx_fee
                if block.miner == address and tx.tx_type not in ('genesis', 'reward'):
                    balance += tx_fee
        self.balances[address] = balance
        return balance

    def get_nonce(self, address):
        if address not in self.nonces:
            self.nonces[address] = 0
            for block in self.blockchain.chain:
                for tx in block.transactions:
                    if tx.sender == address:
                        self.nonces[address] += 1
        return self.nonces[address]

    def estimate_transaction_fee(
        self,
        sender_address,
        recipient,
        amount=0,
        data=None,
        tx_type='transfer',
        priority='standard',
        gas_price=1.0,
        function_name=None
    ):
        compiled_contract = None
        if tx_type == 'deploy_contract' and data and data.get('compiled_contract'):
            compiled_contract = data['compiled_contract']
        if tx_type == 'call_contract' and data and data.get('contract_address'):
            contract = self.contract_executor.get_contract(data['contract_address'])
            if contract:
                compiled_contract = contract.get('compiled')

        fee_est = FeeModel.estimate_fee(
            tx_type=tx_type,
            data=data,
            priority=priority,
            compiled_contract=compiled_contract,
            function_name=function_name,
            gas_price=gas_price
        )

        sender_balance = self.get_balance(sender_address)
        total_required = round(amount + fee_est['total'], 4)
        can_afford = sender_balance >= total_required

        fee_est['sender_balance'] = sender_balance
        fee_est['total_required'] = total_required
        fee_est['can_afford'] = can_afford
        fee_est['shortfall'] = round(max(0, total_required - sender_balance), 4)

        pending_count = self.transaction_pool.get_transaction_count()
        if priority == 'fast':
            fee_est['estimated_blocks'] = 1 if pending_count < 50 else 2
            fee_est['packing_priority'] = '高优先级，大概率下一个区块打包'
        elif priority == 'standard':
            fee_est['estimated_blocks'] = 1 if pending_count < 20 else (2 if pending_count < 50 else 3)
            fee_est['packing_priority'] = '标准优先级，通常1-2个区块内打包'
        else:
            fee_est['estimated_blocks'] = max(1, pending_count // 10 + 1)
            fee_est['packing_priority'] = '低优先级，可能需要等待多个区块'

        fee_est['pending_transactions_in_pool'] = pending_count
        return fee_est

    def create_transaction(self, sender_wallet, recipient, amount, data=None, tx_type='transfer',
                           priority='standard', gas_price=1.0, function_name=None):
        if not data:
            data = {}

        fee_est = self.estimate_transaction_fee(
            sender_wallet.address,
            recipient,
            amount=amount,
            data=data,
            tx_type=tx_type,
            priority=priority,
            gas_price=gas_price,
            function_name=function_name
        )

        total_cost = round(amount + fee_est['total'], 4)
        balance = self.get_balance(sender_wallet.address)
        if balance < total_cost:
            return None, f"Insufficient balance: need {total_cost} (amount={amount} + fee={fee_est['total']}), have {balance}"

        data['_fee'] = fee_est['total']
        data['_fee_breakdown'] = fee_est['breakdown']
        data['_priority'] = priority
        data['_gas_price'] = gas_price

        nonce = self.get_nonce(sender_wallet.address)
        tx = Transaction(
            sender=sender_wallet.address,
            recipient=recipient,
            amount=amount,
            data=data,
            tx_type=tx_type,
            nonce=nonce
        )
        tx.sign(sender_wallet)
        return tx, None

    def submit_transaction(self, transaction):
        if not transaction.verify_signature():
            return False, "Invalid signature"

        fee = transaction.data.get('_fee', 0)
        if transaction.tx_type == 'transfer':
            balance = self.get_balance(transaction.sender)
            total_cost = round(transaction.amount + fee, 4)
            if balance < total_cost:
                return False, f"Insufficient balance: need {total_cost}, have {balance}"

        if transaction.tx_type == 'deploy_contract':
            try:
                compiled_contract = transaction.data.get('compiled_contract')
                if compiled_contract:
                    original_tx_hash = transaction.get_hash()
                    contract_address = self.contract_executor.deploy_contract(
                        compiled_contract,
                        transaction.sender,
                        transaction.amount
                    )
                    self.contract_deployments[original_tx_hash] = contract_address
                    transaction.data['contract_address'] = contract_address
            except Exception as e:
                return False, f"Contract deployment failed: {str(e)}"

        if transaction.tx_type == 'call_contract':
            try:
                contract_address = transaction.data.get('contract_address')
                function_name = transaction.data.get('function_name')
                params = transaction.data.get('params', {})
                is_readonly = transaction.data.get('readonly', False)

                if is_readonly:
                    return False, "Read-only calls should use call_contract_readonly()"

                self.contract_executor.call_function(
                    contract_address,
                    function_name,
                    params,
                    transaction.sender,
                    transaction.amount,
                    False
                )
            except Exception as e:
                return False, f"Contract call failed: {str(e)}"

        self.transaction_pool.pending_transactions.append(transaction)
        self.nonces[transaction.sender] = self.nonces.get(transaction.sender, 0) + 1
        return True, None

    def call_contract_readonly(self, caller_address, contract_address, function_name, params=None):
        try:
            result = self.contract_executor.call_function(
                contract_address,
                function_name,
                params or {},
                caller_address,
                0,
                True
            )
            return result, None
        except Exception as e:
            return None, str(e)

    def mine_pending_transactions(self, miner_address):
        pending_txs = self.transaction_pool.get_pending_transactions()
        if not pending_txs:
            return None, "No pending transactions"

        priority_order = {'fast': 0, 'standard': 1, 'slow': 2}
        sorted_pending = sorted(
            pending_txs,
            key=lambda tx: (
                priority_order.get(tx.data.get('_priority', 'standard'), 1),
                -tx.data.get('_fee', 0)
            )
        )

        new_block = self.blockchain.mine_block(sorted_pending, miner_address)
        self.transaction_pool.remove_transactions(sorted_pending)
        self._update_balances_from_block(new_block)
        return new_block, None

    def _update_balances_from_block(self, block):
        for tx in block.transactions:
            fee = tx.data.get('_fee', 0) if tx.tx_type not in ('genesis', 'reward') else 0
            if tx.sender != '0x0000000000000000000000000000000000000000':
                self.balances[tx.sender] = round(self.balances.get(tx.sender, 0) - tx.amount - fee, 4)
            self.balances[tx.recipient] = round(self.balances.get(tx.recipient, 0) + tx.amount, 4)
            if block.miner and fee > 0:
                self.balances[block.miner] = round(self.balances.get(block.miner, 0) + fee, 4)
                self.collected_fees[block.miner] = round(self.collected_fees.get(block.miner, 0) + fee, 4)

    def get_transaction_history(self, address=None, search=None, tx_type_filter=None,
                                limit=None, offset=0):
        history = []
        search_lower = search.lower() if search else None

        for block in self.blockchain.chain:
            for tx in block.transactions:
                tx_dict = tx.to_dict()
                tx_dict['block_hash'] = block.hash
                tx_dict['block_index'] = block.index
                tx_dict['tx_hash'] = tx.get_hash()
                tx_dict['fee'] = tx.data.get('_fee', 0)
                tx_dict['priority'] = tx.data.get('_priority', 'standard')

                matches = True
                if address and tx.sender != address and tx.recipient != address:
                    matches = False
                if search_lower and matches:
                    sender_match = search_lower in tx.sender.lower()
                    recipient_match = search_lower in tx.recipient.lower()
                    tx_hash_match = search_lower in tx_dict['tx_hash'].lower()
                    contract_addr = (tx.data.get('contract_address') or '').lower()
                    contract_match = search_lower in contract_addr
                    if not (sender_match or recipient_match or tx_hash_match or contract_match):
                        matches = False
                if tx_type_filter and tx.tx_type != tx_type_filter:
                    matches = False

                if matches:
                    history.append(tx_dict)

        history.sort(key=lambda x: x['timestamp'], reverse=True)

        total = len(history)
        if offset:
            history = history[offset:]
        if limit:
            history = history[:limit]

        return {
            'total': total,
            'limit': limit,
            'offset': offset,
            'transactions': history
        }

    def get_pending_transactions(self):
        result = []
        for tx in self.transaction_pool.get_pending_transactions():
            tx_dict = tx.to_dict()
            tx_dict['tx_hash'] = tx.get_hash()
            tx_dict['fee'] = tx.data.get('_fee', 0)
            tx_dict['priority'] = tx.data.get('_priority', 'standard')
            result.append(tx_dict)
        return result

    def deploy_contract(self, sender_wallet, solidity_code, value=0, priority='standard', gas_price=1.0):
        try:
            compiled = ContractCompiler.compile(solidity_code)
        except Exception as e:
            return None, f"Compilation failed: {str(e)}"

        tx, error = self.create_transaction(
            sender_wallet,
            '0x0000000000000000000000000000000000000000',
            value,
            data={'compiled_contract': compiled, 'source_code': solidity_code},
            tx_type='deploy_contract',
            priority=priority,
            gas_price=gas_price
        )
        if error:
            return None, error

        original_tx_hash = tx.get_hash()
        success, error = self.submit_transaction(tx)
        if not success:
            return None, error

        contract_address = self.contract_deployments.get(original_tx_hash)
        return {
            'transaction_hash': original_tx_hash,
            'contract_address': contract_address,
            'compiled_contract': compiled,
            'fee': tx.data.get('_fee', 0)
        }, None

    def call_contract_function(self, sender_wallet, contract_address, function_name, params=None,
                                value=0, readonly=False, priority='standard', gas_price=1.0):
        if readonly:
            result, error = self.call_contract_readonly(
                sender_wallet.address,
                contract_address,
                function_name,
                params
            )
            if error:
                return None, error
            return {'transaction_hash': None, 'result': result}, None

        tx, error = self.create_transaction(
            sender_wallet,
            contract_address,
            value,
            data={
                'contract_address': contract_address,
                'function_name': function_name,
                'params': params or {},
                'readonly': False
            },
            tx_type='call_contract',
            priority=priority,
            gas_price=gas_price,
            function_name=function_name
        )
        if error:
            return None, error

        success, error = self.submit_transaction(tx)
        if not success:
            return None, error

        return {
            'transaction_hash': tx.get_hash(),
            'result': None,
            'fee': tx.data.get('_fee', 0)
        }, None

    def get_contract(self, contract_address):
        contract = self.contract_executor.get_contract(contract_address)
        if not contract:
            return None
        return {
            'address': contract_address,
            'contract_name': contract['compiled']['contract_name'],
            'abi': contract['compiled']['abi'],
            'storage': contract['storage'],
            'balance': contract['balance'],
            'deployer': contract['deployer'],
            'source_code': contract['compiled']['source_code'],
            'functions': contract['compiled']['functions']
        }

    def get_all_contracts(self, search=None):
        contracts = self.contract_executor.get_all_contracts()
        result = []
        search_lower = search.lower() if search else None
        for addr, contract in contracts.items():
            if search_lower:
                if (search_lower not in addr.lower() and
                    search_lower not in contract['compiled']['contract_name'].lower() and
                    search_lower not in (contract.get('deployer') or '').lower()):
                    continue
            result.append({
                'address': addr,
                'contract_name': contract['compiled']['contract_name'],
                'balance': contract['balance'],
                'deployer': contract['deployer']
            })
        return result

    def get_chain_info(self):
        validation_errors = self.blockchain.get_validation_errors()
        return {
            'length': self.blockchain.get_chain_length(),
            'last_block': self.blockchain.get_last_block().to_dict(),
            'difficulty': self.blockchain.difficulty,
            'reward': self.blockchain.reward,
            'pending_txs': self.transaction_pool.get_transaction_count(),
            'is_valid': len(validation_errors) == 0,
            'validation_errors': validation_errors,
            'fee_model': {
                'base_fees': FeeModel.BASE_FEES,
                'priority_multipliers': FeeModel.PRIORITY_MULTIPLIERS,
                'data_fee_per_kb': FeeModel.DATA_FEE_PER_KB,
                'opcode_fee_per_10': FeeModel.OPCODE_FEE_PER_10
            }
        }
