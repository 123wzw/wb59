from flask import Flask, request, jsonify
from flask_cors import CORS
from node import BlockchainNode
from wallet import AccountManager, Wallet
from transaction import Transaction
from evm import ContractCompiler

app = Flask(__name__)
CORS(app)

node = BlockchainNode(difficulty=3, reward=50)
account_manager = AccountManager()

DEFAULT_CONTRACTS = {
    'simpleStorage': '''
contract SimpleStorage {
    uint256 storedData;
    
    function set(uint256 x) {
        storage["storedData"] = x;
    }
    
    function get() view returns (uint256) {
        return storage["storedData"];
    }
}
    ''',
    'nameRegistry': '''
contract NameRegistry {
    function register(string name) {
        storage["name"] = name;
        storage["owner"] = msg.sender;
    }
    
    function getName() view returns (string) {
        return storage["name"];
    }
    
    function getOwner() view returns (address) {
        return storage["owner"];
    }
}
    ''',
    'piggyBank': '''
contract PiggyBank {
    function deposit() {
        storage["balance"] = msg.value;
        storage["owner"] = msg.sender;
    }
    
    function getBalance() view returns (uint256) {
        return storage["balance"];
    }
}
    '''
}


@app.route('/api/chain/info', methods=['GET'])
def get_chain_info():
    return jsonify(node.get_chain_info())


@app.route('/api/chain/blocks', methods=['GET'])
def get_blocks():
    return jsonify(node.blockchain.to_dict())


@app.route('/api/chain/blocks/<int:index>', methods=['GET'])
def get_block(index):
    block = node.blockchain.get_block_by_index(index)
    if block:
        return jsonify(block.to_dict())
    return jsonify({'error': 'Block not found'}), 404


@app.route('/api/accounts', methods=['GET'])
def get_accounts():
    accounts = account_manager.get_all_accounts()
    for acc in accounts:
        acc['balance'] = node.get_balance(acc['address'])
        acc['nonce'] = node.get_nonce(acc['address'])
    return jsonify(accounts)


@app.route('/api/accounts', methods=['POST'])
def create_account():
    wallet = account_manager.create_account()
    node.balances[wallet['address']] = 100
    return jsonify(wallet)


@app.route('/api/accounts/import', methods=['POST'])
def import_account():
    data = request.get_json()
    private_key = data.get('private_key')
    if not private_key:
        return jsonify({'error': 'Private key required'}), 400
    try:
        wallet = account_manager.import_account(private_key)
        return jsonify(wallet)
    except Exception as e:
        return jsonify({'error': str(e)}), 400


@app.route('/api/accounts/<address>', methods=['GET'])
def get_account(address):
    account = account_manager.get_account(address)
    if account:
        return jsonify({
            'address': account.address,
            'public_key': account.get_public_key_hex(),
            'balance': node.get_balance(address),
            'nonce': node.get_nonce(address)
        })
    return jsonify({'error': 'Account not found'}), 404


@app.route('/api/accounts/<address>/balance', methods=['GET'])
def get_balance(address):
    return jsonify({
        'address': address,
        'balance': node.get_balance(address)
    })


@app.route('/api/transactions', methods=['GET'])
def get_transactions():
    address = request.args.get('address')
    search = request.args.get('search')
    tx_type_filter = request.args.get('tx_type')
    try:
        limit = int(request.args.get('limit')) if request.args.get('limit') else None
        offset = int(request.args.get('offset')) if request.args.get('offset') else 0
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid limit or offset'}), 400

    result = node.get_transaction_history(
        address=address,
        search=search,
        tx_type_filter=tx_type_filter,
        limit=limit,
        offset=offset
    )
    return jsonify(result)


@app.route('/api/transactions/pending', methods=['GET'])
def get_pending_transactions():
    return jsonify(node.get_pending_transactions())


@app.route('/api/transactions/estimate-fee', methods=['POST'])
def estimate_fee():
    data = request.get_json()
    sender = data.get('sender')
    recipient = data.get('recipient', '')
    amount = data.get('amount', 0)
    tx_type = data.get('tx_type', 'transfer')
    priority = data.get('priority', 'standard')
    gas_price = data.get('gas_price', 1.0)
    extra_data = data.get('data')
    function_name = data.get('function_name')

    if not sender:
        return jsonify({'error': 'Sender required'}), 400

    if priority not in ('slow', 'standard', 'fast'):
        return jsonify({'error': 'Invalid priority, must be slow/standard/fast'}), 400

    wallet = account_manager.get_account(sender)
    if not wallet:
        return jsonify({'error': 'Sender account not found'}), 404

    compiled_contract = None
    if tx_type == 'deploy_contract' and extra_data and extra_data.get('compiled_contract'):
        compiled_contract = extra_data['compiled_contract']

    fee_data = data.get('data') or {}
    if tx_type == 'deploy_contract':
        code = data.get('code')
        if code:
            try:
                compiled = ContractCompiler.compile(code)
                fee_data = {'compiled_contract': compiled, 'source_code': code}
            except Exception:
                pass

    result = node.estimate_transaction_fee(
        sender_address=sender,
        recipient=recipient,
        amount=amount,
        data=fee_data,
        tx_type=tx_type,
        priority=priority,
        gas_price=gas_price,
        function_name=function_name
    )
    return jsonify(result)


@app.route('/api/transactions', methods=['POST'])
def create_transaction():
    data = request.get_json()
    sender = data.get('sender')
    recipient = data.get('recipient')
    amount = data.get('amount', 0)
    priority = data.get('priority', 'standard')
    gas_price = data.get('gas_price', 1.0)

    if not sender or not recipient:
        return jsonify({'error': 'Sender and recipient required'}), 400

    wallet = account_manager.get_account(sender)
    if not wallet:
        return jsonify({'error': 'Sender account not found'}), 404

    tx, error = node.create_transaction(
        wallet, recipient, amount,
        priority=priority, gas_price=gas_price
    )
    if error:
        return jsonify({'error': error}), 400

    success, error = node.submit_transaction(tx)
    if not success:
        return jsonify({'error': error}), 400

    return jsonify({
        'transaction_hash': tx.get_hash(),
        'transaction': tx.to_dict(),
        'fee': tx.data.get('_fee', 0),
        'priority': tx.data.get('_priority', 'standard')
    })


@app.route('/api/mine', methods=['POST'])
def mine():
    data = request.get_json() or {}
    miner = data.get('miner')

    if not miner:
        accounts = account_manager.get_all_accounts()
        if accounts:
            miner = accounts[0]['address']
        else:
            return jsonify({'error': 'No miner address provided'}), 400

    block, error = node.mine_pending_transactions(miner)
    if error:
        return jsonify({'error': error}), 400

    total_fees = 0
    for tx in block.transactions:
        if tx.tx_type not in ('genesis', 'reward'):
            total_fees += tx.data.get('_fee', 0)

    return jsonify({
        'message': 'Block mined successfully',
        'block': block.to_dict(),
        'reward': node.blockchain.reward,
        'total_fees_collected': round(total_fees, 4),
        'miner_total_earned': round(node.blockchain.reward + total_fees, 4)
    })


@app.route('/api/contracts/compiler/defaults', methods=['GET'])
def get_default_contracts():
    return jsonify(DEFAULT_CONTRACTS)


@app.route('/api/contracts/compile', methods=['POST'])
def compile_contract():
    data = request.get_json()
    code = data.get('code')
    if not code:
        return jsonify({'error': 'Code required'}), 400

    try:
        compiled = ContractCompiler.compile(code)
        return jsonify(compiled)
    except Exception as e:
        return jsonify({'error': str(e)}), 400


@app.route('/api/contracts', methods=['GET'])
def get_contracts():
    search = request.args.get('search')
    return jsonify(node.get_all_contracts(search=search))


@app.route('/api/contracts/<address>', methods=['GET'])
def get_contract(address):
    contract = node.get_contract(address)
    if contract:
        return jsonify(contract)
    return jsonify({'error': 'Contract not found'}), 404


@app.route('/api/contracts/deploy', methods=['POST'])
def deploy_contract():
    data = request.get_json()
    sender = data.get('sender')
    code = data.get('code')
    value = data.get('value', 0)
    priority = data.get('priority', 'standard')
    gas_price = data.get('gas_price', 1.0)

    if not sender or not code:
        return jsonify({'error': 'Sender and code required'}), 400

    wallet = account_manager.get_account(sender)
    if not wallet:
        return jsonify({'error': 'Sender account not found'}), 404

    result, error = node.deploy_contract(wallet, code, value, priority=priority, gas_price=gas_price)
    if error:
        return jsonify({'error': error}), 400

    return jsonify(result)


@app.route('/api/contracts/call', methods=['POST'])
def call_contract():
    data = request.get_json()
    sender = data.get('sender')
    contract_address = data.get('contract_address')
    function_name = data.get('function_name')
    params = data.get('params', {})
    value = data.get('value', 0)
    readonly = data.get('readonly', False)
    priority = data.get('priority', 'standard')
    gas_price = data.get('gas_price', 1.0)

    if not sender or not contract_address or not function_name:
        return jsonify({'error': 'Sender, contract_address, and function_name required'}), 400

    wallet = account_manager.get_account(sender)
    if not wallet:
        return jsonify({'error': 'Sender account not found'}), 404

    result, error = node.call_contract_function(
        wallet, contract_address, function_name,
        params, value, readonly,
        priority=priority, gas_price=gas_price
    )
    if error:
        return jsonify({'error': error}), 400

    return jsonify(result)


@app.route('/api/contracts/<address>/storage', methods=['GET'])
def get_contract_storage(address):
    contract = node.contract_executor.get_contract(address)
    if not contract:
        return jsonify({'error': 'Contract not found'}), 404
    return jsonify(contract.get('storage', {}))


@app.route('/api/faucet/<address>', methods=['POST'])
def faucet(address):
    amount = 100
    node.balances[address] = node.balances.get(address, 0) + amount
    return jsonify({
        'address': address,
        'amount': amount,
        'new_balance': node.get_balance(address)
    })


@app.route('/api/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'message': 'Blockchain node is running'})


if __name__ == '__main__':
    print('Creating initial test accounts...')
    for _ in range(3):
        account_manager.create_account()

    accounts = account_manager.get_all_accounts()
    for acc in accounts:
        node.balances[acc['address']] = 100
        print(f'  {acc["address"]}: 100 tokens')

    print('\nBlockchain Sandbox API starting on http://localhost:5000')
    print('Available endpoints:')
    print('  GET  /api/health - Health check')
    print('  GET  /api/chain/info - Chain information')
    print('  GET  /api/transactions?search=xx - Search transactions by address/contract/hash')
    print('  POST /api/transactions/estimate-fee - Estimate transaction fee')
    print('  POST /api/transactions - Create transaction (with priority)')
    print('  POST /api/mine - Mine pending transactions (sorted by priority)')
    print('  POST /api/contracts/deploy - Deploy contract (with priority)')
    print('  POST /api/contracts/call - Call contract function (with priority)')

    app.run(host='0.0.0.0', port=5000, debug=True)
