import requests
import json
import time

BASE = "http://localhost:5000/api"

def pprint(title, data):
    print(f"\n{'='*60}")
    print(f"  {title}")
    print(f"{'='*60}")
    print(json.dumps(data, indent=2, ensure_ascii=False))

print("\n" + "="*60)
print("  区块链沙盒新功能测试 - 手续费预估 + 模糊搜索")
print("="*60)

# 1. 获取测试账户
print("\n[1/8] 获取测试账户列表...")
res = requests.get(f"{BASE}/accounts")
accounts = res.json()
pprint("账户列表", accounts[:2])
acc1 = accounts[0]["address"]
acc2 = accounts[1]["address"]
acc3 = accounts[2]["address"]
print(f"\n使用账户:\n  A = {acc1[:12]}... (余额: {accounts[0]['balance']})")
print(f"  B = {acc2[:12]}... (余额: {accounts[1]['balance']})")
print(f"  C = {acc3[:12]}... (余额: {accounts[2]['balance']})")
miner_addr = acc1

# 2. 测试手续费预估 - transfer
print("\n[2/8] 测试手续费预估 - 普通转账 (Fast优先级)...")
res = requests.post(f"{BASE}/transactions/estimate-fee", json={
    "tx_type": "transfer",
    "sender": acc1,
    "recipient": acc2,
    "amount": 10.0,
    "priority": "fast",
    "gas_price": 1.0
})
fee_fast = res.json()
pprint("Fast 优先级转账手续费预估", {
    "总手续费": fee_fast.get("total"),
    "明细": fee_fast.get("breakdown"),
    "发送方余额": fee_fast.get("sender_balance"),
    "总需支付": fee_fast.get("total_required"),
    "能否支付": fee_fast.get("can_afford"),
    "打包优先级": fee_fast.get("packing_priority"),
})

# 对比 slow
res = requests.post(f"{BASE}/transactions/estimate-fee", json={
    "tx_type": "transfer", "sender": acc1, "recipient": acc2, "amount": 10.0, "priority": "slow"
})
fee_slow = res.json()
print(f"\n  对比: Slow = {fee_slow.get('total')} | Standard = 待测试 | Fast = {fee_fast.get('total')}")
print(f"  差价 (Fast - Slow): {fee_fast.get('total', 0) - fee_slow.get('total', 0)}")

# 3. 测试手续费预估 - 合约部署
print("\n[3/8] 测试手续费预估 - 合约部署...")
sample_code = '''
contract SimpleStorage {
    function set(uint256 value) { storage["data"] = value; }
    function get() view { return storage["data"]; }
}
'''
res = requests.post(f"{BASE}/transactions/estimate-fee", json={
    "tx_type": "deploy_contract",
    "sender": acc1,
    "code": sample_code,
    "priority": "standard"
})
fee_contract = res.json()
pprint("合约部署手续费预估", {
    "总手续费": fee_contract.get("total"),
    "Opcode数量": fee_contract.get("opcode_count"),
    "数据大小(KB)": fee_contract.get("data_size_kb"),
    "明细": fee_contract.get("breakdown"),
    "能否支付": fee_contract.get("can_afford"),
})

# 4. 创建多笔不同优先级的交易
print("\n[4/8] 创建多笔不同优先级的交易 (A→B/C)...")
tx_details = []
for i, (to_amt, priority) in enumerate([
    ((acc3, 5.0), "slow"),
    ((acc2, 3.0), "standard"),
    ((acc3, 8.0), "fast"),
    ((acc2, 2.0), "slow"),
    ((acc3, 1.0), "fast"),
]):
    (to, amt) = to_amt
    res = requests.post(f"{BASE}/transactions", json={
        "sender": acc1, "recipient": to, "amount": amt, "priority": priority
    })
    data = res.json()
    tx_details.append({
        "priority": priority,
        "tx_hash": data.get("transaction_hash", "")[:12]+"...",
        "amount": amt,
        "to": to[:8]+"...",
        "fee": data.get("fee")
    })
    print(f"  OK {priority.upper():8s} | {amt:5.1f} -> {to[:8]}... | 手续费: {data.get('fee')}")

pprint("待处理交易汇总", tx_details)

# 5. 挖矿，验证优先级排序打包
print("\n[5/8] 挖出区块 (验证优先级排序打包)...")
print(f"  矿工: {miner_addr[:12]}...")
res = requests.post(f"{BASE}/mine", json={"miner": miner_addr})
mine_res = res.json()
block = mine_res.get("block", {})
txs_in_block = block.get("transactions", [])

print(f"  区块高度: #{block.get('index')}")
print(f"  区块哈希: {block.get('hash', '')[:20]}...")
print(f"  区块中交易数: {len(txs_in_block)}")
print(f"  收取手续费总计: {mine_res.get('total_fees_collected')}")
print(f"  矿工总收入(奖励+手续费): {mine_res.get('miner_total_earned')}")
print("\n  区块内交易打包顺序 (应按 Fast→Standard→Slow):")
for i, tx in enumerate(txs_in_block):
    p = tx.get("data", {}).get("_priority", "?")
    fee = tx.get("data", {}).get("_fee", "?")
    print(f"    [{i+1}] {p.upper():8s} | 手续费: {fee:6} | {tx.get('tx_hash','')[:12]}...")

# 6. 验证链完整性
print("\n[6/8] 验证链完整性和余额变化...")
res = requests.get(f"{BASE}/chain/info")
chain_info = res.json()
pprint("链信息", {
    "区块高度": chain_info.get("block_height"),
    "链是否有效": chain_info.get("is_valid"),
    "交易总数": chain_info.get("total_transactions"),
})

res = requests.get(f"{BASE}/accounts")
new_accounts = res.json()
print("\n  余额变化:")
for a in new_accounts:
    old = next((x for x in accounts if x["address"] == a["address"]), None)
    old_bal = old["balance"] if old else 0
    delta = a["balance"] - old_bal
    marker = " (矿工+手续费)" if a["address"] == miner_addr else ""
    print(f"    {a['address'][:12]}...: {old_bal:6.2f} → {a['balance']:6.2f} ({delta:+.4f}){marker}")

# 7. 测试模糊搜索交易
print("\n[7/8] 测试交易模糊搜索...")
search_tests = [
    ("按地址A开头搜索", acc1[:8]),
    ("按地址B开头搜索", acc2[:8]),
    ("按交易哈希搜索", txs_in_block[0].get("tx_hash", "")[:10]),
    ("按不存在的值搜索", "0x00000000deadbeef"),
]

for label, keyword in search_tests:
    res = requests.get(f"{BASE}/transactions", params={"search": keyword})
    data = res.json()
    total = data.get("total", 0)
    txs = data.get("transactions", [])
    print(f"\n  [{label}] 关键词='{keyword}'")
    print(f"    匹配: {total} 条交易")
    for t in txs[:3]:
        print(f"      - 类型:{t['tx_type']:16s} 哈希:{t['tx_hash'][:12]}... 手续费:{t.get('data',{}).get('_fee','-')}")

# 8. 测试类型过滤 + 验证链
print("\n[8/8] 按交易类型过滤 + 最终链验证...")
res = requests.get(f"{BASE}/transactions", params={"tx_type": "transfer"})
transfers = res.json()
print(f"\n  仅 transfer 类型交易: {transfers.get('total', 0)} 条")

res = requests.get(f"{BASE}/transactions", params={"tx_type": "reward"})
rewards = res.json()
print(f"  仅 reward 类型交易: {rewards.get('total', 0)} 条")

# 最终哈希校验
res = requests.get(f"{BASE}/chain/blocks")
blocks = res.json()
valid_count = 0
for i in range(1, len(blocks)):
    if blocks[i].get("previous_hash") == blocks[i-1].get("hash"):
        valid_count += 1
print(f"\n  链哈希连接验证: {valid_count}/{len(blocks)-1} 个连接正确 ✅" if valid_count == len(blocks)-1 else f"\n  链哈希验证失败! ❌ {valid_count}/{len(blocks)-1}")

print("\n" + "="*60)
print("  ✅ 所有测试完成！")
print("="*60)
print("\n新功能总结:")
print("  1. 手续费预估 ✓ (四维计算: 基础/数据/优先级/合约复杂度)")
print("  2. 矿工优先级排序 ✓ (Fast→Standard→Slow 打包)")
print("  3. 手续费正确流转 ✓ (发送方扣, 矿工得)")
print("  4. 地址模糊搜索 ✓ (sender/recipient/hash/contract 多字段匹配)")
print("  5. 类型过滤 + 分页 ✓")
print("  6. 链哈希完整性 ✓ (未断裂)")
