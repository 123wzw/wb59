import json
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


class FeeModel:
    BASE_FEES = {
        'transfer': 0.1,
        'deploy_contract': 1.0,
        'call_contract': 0.2,
        'reward': 0.0,
        'genesis': 0.0,
    }

    PRIORITY_MULTIPLIERS = {
        'slow': 0.0,
        'standard': 0.1,
        'fast': 0.5,
    }

    DATA_FEE_PER_KB = 0.05
    OPCODE_FEE_PER_10 = 0.1

    @staticmethod
    def calculate_data_size_kb(data):
        if not data:
            return 0.0
        try:
            data_str = json.dumps(data, sort_keys=True, ensure_ascii=False)
            size_bytes = len(data_str.encode('utf-8'))
            return round(size_bytes / 1024.0, 6)
        except Exception:
            return 0.0

    @staticmethod
    def estimate_contract_complexity(compiled_contract=None, function_name=None):
        opcode_count = 0
        if compiled_contract:
            bytecode = compiled_contract.get('bytecode', [])
            opcode_count = len([op for op in bytecode if not op.startswith('FUNC_')])
        if function_name and compiled_contract:
            functions = compiled_contract.get('functions', {})
            func_data = functions.get(function_name)
            if func_data:
                body = func_data.get('body', '')
                lines = [l.strip() for l in body.split('\n') if l.strip()]
                opcode_count = max(opcode_count, len(lines) * 2)
        return opcode_count

    @staticmethod
    def estimate_fee(
        tx_type='transfer',
        data=None,
        priority='standard',
        compiled_contract=None,
        function_name=None,
        gas_price=1.0
    ):
        base_fee = FeeModel.BASE_FEES.get(tx_type, 0.1)

        data_size_kb = FeeModel.calculate_data_size_kb(data)
        data_fee = round(data_size_kb * FeeModel.DATA_FEE_PER_KB, 4)

        priority_fee = FeeModel.PRIORITY_MULTIPLIERS.get(priority, 0.1)

        complexity_fee = 0.0
        if tx_type in ('deploy_contract', 'call_contract'):
            opcode_count = FeeModel.estimate_contract_complexity(
                compiled_contract, function_name
            )
            complexity_fee = round((opcode_count / 10.0) * FeeModel.OPCODE_FEE_PER_10, 4)
            if tx_type == 'deploy_contract' and compiled_contract:
                state_vars = compiled_contract.get('state_variables', {})
                functions = compiled_contract.get('functions', {})
                complexity_fee += round(len(state_vars) * 0.05 + len(functions) * 0.1, 4)

        total_fee = round((base_fee + data_fee + priority_fee + complexity_fee) * gas_price, 4)

        return {
            'base_fee': round(base_fee * gas_price, 4),
            'data_fee': round(data_fee * gas_price, 4),
            'priority_fee': round(priority_fee * gas_price, 4),
            'complexity_fee': round(complexity_fee * gas_price, 4),
            'data_size_kb': data_size_kb,
            'opcode_count': FeeModel.estimate_contract_complexity(compiled_contract, function_name) if tx_type in ('deploy_contract', 'call_contract') else 0,
            'priority': priority,
            'gas_price': gas_price,
            'total': total_fee,
            'breakdown': {
                '基础费': f'{round(base_fee * gas_price, 4)} ({tx_type})',
                '数据费': f'{round(data_fee * gas_price, 4)} ({data_size_kb:.4f} KB × {FeeModel.DATA_FEE_PER_KB}/KB)',
                '优先级费': f'{round(priority_fee * gas_price, 4)} ({priority})',
                '合约复杂度费': f'{round(complexity_fee * gas_price, 4)}' if tx_type in ('deploy_contract', 'call_contract') else None,
            }
        }

    @staticmethod
    def deduct_fee(sender_balance, fee):
        if sender_balance < fee['total']:
            return False, None
        return True, round(sender_balance - fee['total'], 4)
